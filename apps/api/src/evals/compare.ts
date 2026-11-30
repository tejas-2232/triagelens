import type { EvalResultRecord, EvalRunRecord, ExpectedTriage } from "./repository.js";

export const caseChanges = [
  "regressed",
  "fixed",
  "still_failing",
  "added",
  "removed",
  "still_passing",
] as const;
export type CaseChange = (typeof caseChanges)[number];

export interface CaseComparison {
  caseId: string;
  subject: string;
  tags: string[];
  expected: ExpectedTriage;
  change: CaseChange;
  base: EvalResultRecord | null;
  head: EvalResultRecord | null;
}

export interface ScoreDelta {
  scorer: string;
  base: number | null;
  head: number | null;
  /** head - base, rounded; null when either side lacks the scorer. */
  delta: number | null;
}

export interface RunComparison {
  base: EvalRunRecord;
  head: EvalRunRecord;
  /** False when the runs used different dataset contents, so scores aren't like-for-like. */
  sameDataset: boolean;
  scores: ScoreDelta[];
  counts: Record<CaseChange, number>;
  /** Changed cases first (regressed, fixed, ...), then by case id. */
  cases: CaseComparison[];
}

function changeFor(base: EvalResultRecord | undefined, head: EvalResultRecord | undefined): CaseChange {
  if (!base) return "added";
  if (!head) return "removed";
  if (base.passed === head.passed) return head.passed ? "still_passing" : "still_failing";
  return head.passed ? "fixed" : "regressed";
}

/** Compares `head` against `base` case by case, matching results on case id. */
export function compareRuns(
  base: EvalRunRecord,
  baseResults: EvalResultRecord[],
  head: EvalRunRecord,
  headResults: EvalResultRecord[],
): RunComparison {
  const baseById = new Map(baseResults.map((r) => [r.caseId, r]));
  const headById = new Map(headResults.map((r) => [r.caseId, r]));
  const caseIds = [...new Set([...baseById.keys(), ...headById.keys()])];

  const counts = Object.fromEntries(caseChanges.map((c) => [c, 0])) as Record<CaseChange, number>;
  const cases = caseIds.map((caseId): CaseComparison => {
    const b = baseById.get(caseId);
    const h = headById.get(caseId);
    const latest = (h ?? b)!;
    const change = changeFor(b, h);
    counts[change]++;
    return {
      caseId,
      subject: latest.subject,
      tags: latest.tags,
      expected: latest.expected,
      change,
      base: b ?? null,
      head: h ?? null,
    };
  });
  cases.sort(
    (x, y) =>
      caseChanges.indexOf(x.change) - caseChanges.indexOf(y.change) || x.caseId.localeCompare(y.caseId),
  );

  const scorers = [...new Set([...Object.keys(base.scores), ...Object.keys(head.scores)])];
  // "overall" reads best last, after the individual scorers.
  scorers.sort((x, y) => Number(x === "overall") - Number(y === "overall"));
  const scores = scorers.map((scorer): ScoreDelta => {
    const b = base.scores[scorer] ?? null;
    const h = head.scores[scorer] ?? null;
    return {
      scorer,
      base: b,
      head: h,
      delta: b === null || h === null ? null : Math.round((h - b) * 10_000) / 10_000,
    };
  });

  return {
    base,
    head,
    sameDataset: base.datasetSha256 === head.datasetSha256,
    scores,
    counts,
    cases,
  };
}
