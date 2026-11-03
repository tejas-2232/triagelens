import type { EvalRunSummary, NewEvalResult } from "../apps/api/src/evals/repository.js";

export interface TagSummary {
  cases: number;
  passed: number;
}

export interface RunSummary extends EvalRunSummary {
  cases: number;
  byTag: Record<string, TagSummary>;
}

/** Nearest-rank percentile; null for no values. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(Math.max(rank, 1), sorted.length) - 1]!;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * Pass rate per scorer over the cases where it applied (skips excluded), plus
 * "overall": the share of cases where no scorer failed.
 */
export function summarize(results: NewEvalResult[]): RunSummary {
  const counts = new Map<string, { pass: number; fail: number }>();
  const byTag: Record<string, TagSummary> = {};
  let passedCases = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;

  for (const result of results) {
    for (const score of result.scores) {
      const count = counts.get(score.scorer) ?? { pass: 0, fail: 0 };
      if (score.status === "pass") count.pass++;
      if (score.status === "fail") count.fail++;
      counts.set(score.scorer, count);
    }
    if (result.passed) passedCases++;
    for (const tag of result.tags) {
      const t = (byTag[tag] ??= { cases: 0, passed: 0 });
      t.cases++;
      if (result.passed) t.passed++;
    }
    inputTokens += result.usage.inputTokens;
    outputTokens += result.usage.outputTokens;
    costUsd += result.costUsd;
  }

  const scores: Record<string, number> = {};
  for (const [scorer, { pass, fail }] of counts) {
    if (pass + fail) scores[scorer] = round(pass / (pass + fail));
  }
  if (results.length) scores.overall = round(passedCases / results.length);

  const latencies = results.map((r) => r.latencyMs);
  return {
    cases: results.length,
    scores,
    passedCases,
    byTag,
    usage: { inputTokens, outputTokens },
    costUsd: Number(costUsd.toFixed(8)),
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
  };
}
