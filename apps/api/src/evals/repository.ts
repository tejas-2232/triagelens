import type { Db } from "../db/client.js";
import { redactPii } from "../llm/redact.js";
import type { TriageOutput } from "../triage/schema.js";
import type { TriageStatus } from "../triage/triage.js";

export type EvalRunStatus = "running" | "completed" | "failed";
export type ScoreStatus = "pass" | "fail" | "skip";

export interface ScoreResult {
  scorer: string;
  status: ScoreStatus;
  detail?: string;
}

export interface ExpectedTriage {
  category: string;
  priority: string;
  /** Null when no KB section covers the ticket. */
  citation: string | null;
}

export interface NewEvalRun {
  promptVersion: string;
  provider: string;
  model: string;
  dataset: string;
  datasetSha256: string;
  caseCount: number;
  latencyBudgetMs: number;
  gitSha: string | null;
}

export interface EvalRunSummary {
  scores: Record<string, number>;
  passedCases: number;
  usage: { inputTokens: number; outputTokens: number };
  costUsd: number;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
}

export interface NewEvalResult {
  caseId: string;
  tags: string[];
  subject: string;
  body: string;
  expected: ExpectedTriage;
  status: TriageStatus;
  output: TriageOutput | null;
  error: string | null;
  responseText: string | null;
  scores: ScoreResult[];
  passed: boolean;
  latencyMs: number;
  usage: { inputTokens: number; outputTokens: number };
  costUsd: number;
  traceId: string | null;
}

export interface LatestEvalScores {
  dataset: string;
  promptVersion: string;
  scores: Record<string, number>;
}

interface EvalRunRow {
  id: string;
  status: EvalRunStatus;
  prompt_version: string;
  provider: string;
  model: string;
  dataset: string;
  dataset_sha256: string;
  case_count: number;
  latency_budget_ms: number;
  git_sha: string | null;
  scores: Record<string, number>;
  passed_cases: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: string;
  latency_p50_ms: number | null;
  latency_p95_ms: number | null;
  error: string | null;
  started_at: Date;
  finished_at: Date | null;
}

export interface EvalRunRecord extends NewEvalRun, EvalRunSummary {
  id: string;
  status: EvalRunStatus;
  error: string | null;
  startedAt: Date;
  finishedAt: Date | null;
}

function toRunRecord(row: EvalRunRow): EvalRunRecord {
  return {
    id: row.id,
    status: row.status,
    promptVersion: row.prompt_version,
    provider: row.provider,
    model: row.model,
    dataset: row.dataset,
    datasetSha256: row.dataset_sha256,
    caseCount: row.case_count,
    latencyBudgetMs: row.latency_budget_ms,
    gitSha: row.git_sha,
    scores: row.scores,
    passedCases: row.passed_cases,
    usage: { inputTokens: row.input_tokens, outputTokens: row.output_tokens },
    costUsd: Number(row.cost_usd),
    latencyP50Ms: row.latency_p50_ms,
    latencyP95Ms: row.latency_p95_ms,
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function createEvalRepository(db: Db) {
  return {
    async createRun(run: NewEvalRun): Promise<EvalRunRecord> {
      const [row] = await db("eval_runs")
        .insert({
          prompt_version: run.promptVersion,
          provider: run.provider,
          model: run.model,
          dataset: run.dataset,
          dataset_sha256: run.datasetSha256,
          case_count: run.caseCount,
          latency_budget_ms: run.latencyBudgetMs,
          git_sha: run.gitSha,
        })
        .returning("*");
      return toRunRecord(row as EvalRunRow);
    },

    async insertResult(runId: string, result: NewEvalResult): Promise<void> {
      await db("eval_results").insert({
        run_id: runId,
        case_id: result.caseId,
        // pg would serialize JS arrays as Postgres arrays, not JSON.
        tags: JSON.stringify(result.tags),
        subject: result.subject,
        body: result.body,
        expected: JSON.stringify(result.expected),
        status: result.status,
        output: result.output && JSON.stringify(result.output),
        error: result.error,
        response_text: result.responseText && redactPii(result.responseText),
        scores: JSON.stringify(result.scores),
        passed: result.passed,
        latency_ms: result.latencyMs,
        input_tokens: result.usage.inputTokens,
        output_tokens: result.usage.outputTokens,
        cost_usd: result.costUsd,
        trace_id: result.traceId,
      });
    },

    async completeRun(id: string, summary: EvalRunSummary): Promise<EvalRunRecord> {
      const [row] = await db("eval_runs")
        .where({ id })
        .update({
          status: "completed",
          scores: JSON.stringify(summary.scores),
          passed_cases: summary.passedCases,
          input_tokens: summary.usage.inputTokens,
          output_tokens: summary.usage.outputTokens,
          cost_usd: summary.costUsd,
          latency_p50_ms: summary.latencyP50Ms,
          latency_p95_ms: summary.latencyP95Ms,
          finished_at: db.fn.now(),
        })
        .returning("*");
      return toRunRecord(row as EvalRunRow);
    },

    async failRun(id: string, error: string): Promise<void> {
      await db("eval_runs")
        .where({ id })
        .update({ status: "failed", error, finished_at: db.fn.now() });
    },

    /** Scores of the most recent completed run for each dataset and prompt version. */
    async latestScores(): Promise<LatestEvalScores[]> {
      const rows: Pick<EvalRunRow, "dataset" | "prompt_version" | "scores">[] = await db("eval_runs")
        .distinctOn("dataset", "prompt_version")
        .select("dataset", "prompt_version", "scores")
        .where({ status: "completed" })
        .orderBy([
          { column: "dataset" },
          { column: "prompt_version" },
          { column: "finished_at", order: "desc" },
        ]);
      return rows.map((r) => ({ dataset: r.dataset, promptVersion: r.prompt_version, scores: r.scores }));
    },
  };
}

export type EvalRepository = ReturnType<typeof createEvalRepository>;
