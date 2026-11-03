import { execFileSync } from "node:child_process";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { trace } from "@opentelemetry/api";
import { loadConfig } from "../apps/api/src/config.js";
import { createDb } from "../apps/api/src/db/client.js";
import { createEvalRepository, type NewEvalResult } from "../apps/api/src/evals/repository.js";
import { createProvider } from "../apps/api/src/llm/index.js";
import { promptVersions, type PromptVersion } from "../apps/api/src/llm/prompts/index.js";
import { shutdownTelemetry, startTelemetry } from "../apps/api/src/telemetry/otel.js";
import { createRetriever, loadKnowledgeBase } from "../apps/api/src/triage/retrieval.js";
import { triageCategories } from "../apps/api/src/triage/schema.js";
import { triageTicket, type TriageDeps } from "../apps/api/src/triage/triage.js";
import { datasetsDir, defaultDatasetPath, loadDataset, type EvalCase } from "./dataset.js";
import { defaultScorers, scoreCase, type Scorer } from "./scorers/index.js";
import { summarize, type RunSummary } from "./summary.js";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

const usage = `Usage: npm run eval -- [options]

  --prompt <version>         Prompt version to evaluate (${promptVersions.join(", ")}); defaults to DEFAULT_PROMPT_VERSION
  --dataset <name|path>      Dataset name in evals/datasets (triage, holdout) or a JSONL path (default triage)
  --concurrency <n>          Cases run in parallel (default 4)
  --latency-budget-ms <n>    latency_budget scorer threshold (default 1000)
  --no-save                  Print results without writing to Postgres
  --help`;

function parseOptions() {
  const { values } = parseArgs({
    options: {
      prompt: { type: "string" },
      dataset: { type: "string" },
      concurrency: { type: "string", default: "4" },
      "latency-budget-ms": { type: "string", default: "1000" },
      "no-save": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
  });
  if (values.help) {
    console.log(usage);
    process.exit(0);
  }
  const prompt = values.prompt;
  if (prompt !== undefined && !promptVersions.includes(prompt as PromptVersion)) {
    throw new Error(`Unknown prompt version "${prompt}". Expected one of ${promptVersions.join(", ")}`);
  }
  const positiveInt = (name: string, raw: string) => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a positive integer`);
    return n;
  };
  return {
    prompt: prompt as PromptVersion | undefined,
    dataset: datasetPath(values.dataset),
    concurrency: positiveInt("concurrency", values.concurrency),
    latencyBudgetMs: positiveInt("latency-budget-ms", values["latency-budget-ms"]),
    save: !values["no-save"],
  };
}

/** A bare name like `holdout` means evals/datasets/holdout.jsonl; anything else is a path. */
function datasetPath(value: string | undefined): string {
  if (!value) return defaultDatasetPath;
  if (/^[\w-]+$/.test(value)) return resolve(datasetsDir, `${value}.jsonl`);
  // npm runs the script from evals/, so resolve against where npm was invoked.
  return resolve(process.env.INIT_CWD ?? process.cwd(), value);
}

function gitSha(): string | null {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return null;
  }
}

async function mapPool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

const tracer = trace.getTracer("triagelens.evals");

async function runCase(
  deps: TriageDeps,
  scorers: Scorer[],
  promptVersion: PromptVersion,
  runId: string | null,
  c: EvalCase,
): Promise<NewEvalResult> {
  return tracer.startActiveSpan(
    "eval.case",
    {
      attributes: {
        "eval.case_id": c.id,
        "eval.prompt_version": promptVersion,
        ...(runId && { "eval.run_id": runId }),
      },
    },
    async (span) => {
      try {
        const outcome = await triageTicket(deps, c, promptVersion);
        const { scores, passed } = scoreCase(scorers, { expected: c.expected, outcome });
        span.setAttribute("eval.passed", passed);
        return {
          caseId: c.id,
          tags: c.tags,
          subject: c.subject,
          body: c.body,
          expected: c.expected,
          status: outcome.status,
          output: outcome.output,
          error: outcome.error,
          responseText: outcome.responseText,
          scores,
          passed,
          latencyMs: outcome.latencyMs,
          usage: outcome.usage,
          costUsd: outcome.costUsd,
          traceId: outcome.traceId,
        };
      } finally {
        span.end();
      }
    },
  );
}

function printCase(result: NewEvalResult) {
  const failures = result.scores
    .filter((s) => s.status === "fail")
    .map((s) => `${s.scorer}: ${s.detail}`);
  const mark = result.passed ? "pass" : "FAIL";
  console.log(`  ${mark}  ${result.caseId.padEnd(12)} ${String(result.latencyMs).padStart(5)}ms  ${failures.join("; ")}`);
}

function printSummary(summary: RunSummary, categories: readonly string[]) {
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`.padStart(7);
  console.log("\nScores (pass rate)");
  for (const [scorer, value] of Object.entries(summary.scores)) {
    console.log(`  ${scorer.padEnd(18)} ${pct(value)}`);
  }
  console.log("\nCases passed by category");
  for (const category of categories) {
    const t = summary.byTag[category];
    if (t) console.log(`  ${category.padEnd(18)} ${String(t.passed).padStart(3)}/${t.cases}`);
  }
  console.log(
    `\n${summary.passedCases}/${summary.cases} cases passed · ` +
      `latency p50 ${summary.latencyP50Ms}ms p95 ${summary.latencyP95Ms}ms · ` +
      `${summary.usage.inputTokens + summary.usage.outputTokens} tokens · $${summary.costUsd.toFixed(6)}`,
  );
}

async function main() {
  const options = parseOptions();
  // DATABASE_URL is only needed when saving results.
  const config = loadConfig(options.save ? process.env : { DATABASE_URL: "unused", ...process.env });
  const promptVersion = options.prompt ?? config.DEFAULT_PROMPT_VERSION;

  if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) startTelemetry("triagelens-evals");

  const retriever = createRetriever(loadKnowledgeBase(config.KB_DIR));
  const dataset = loadDataset(options.dataset, new Set(retriever.sections.map((s) => s.id)));
  const provider = createProvider(config);
  const scorers = defaultScorers({ latencyBudgetMs: options.latencyBudgetMs });
  const datasetName = relative(repoRoot, options.dataset);

  console.log(
    `Evaluating prompt ${promptVersion} with ${provider.name}/${provider.defaultModel} on ` +
      `${dataset.cases.length} cases from ${datasetName}\n`,
  );

  const db = options.save ? createDb(config.DATABASE_URL) : null;
  const evals = db && createEvalRepository(db);
  let runId: string | null = null;
  try {
    if (db && evals) {
      await db.migrate.latest();
      const run = await evals.createRun({
        promptVersion,
        provider: provider.name,
        model: provider.defaultModel,
        dataset: datasetName,
        datasetSha256: dataset.sha256,
        caseCount: dataset.cases.length,
        latencyBudgetMs: options.latencyBudgetMs,
        gitSha: gitSha(),
      });
      runId = run.id;
    }

    const results = await mapPool(dataset.cases, options.concurrency, async (c) => {
      const result = await runCase({ provider, retriever }, scorers, promptVersion, runId, c);
      if (evals && runId) await evals.insertResult(runId, result);
      printCase(result);
      return result;
    });

    const summary = summarize(results);
    printSummary(summary, triageCategories);
    if (evals && runId) {
      await evals.completeRun(runId, summary);
      console.log(`Saved eval run ${runId}`);
    }
  } catch (err) {
    if (evals && runId) await evals.failRun(runId, (err as Error).message).catch(() => {});
    throw err;
  } finally {
    await Promise.allSettled([db?.destroy(), shutdownTelemetry()]);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
