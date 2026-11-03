import { citationPresent } from "./citationPresent.js";
import { exactMatch } from "./exactMatch.js";
import { latencyBudget } from "./latencyBudget.js";
import { schemaValid } from "./schemaValid.js";
import type { Scorer, ScoreResult, ScorerInput } from "./types.js";

export { citationPresent, exactMatch, latencyBudget, schemaValid };
export type { Scorer, ScoreResult, ScorerInput };

export function defaultScorers({ latencyBudgetMs }: { latencyBudgetMs: number }): Scorer[] {
  return [
    schemaValid,
    exactMatch("category"),
    exactMatch("priority"),
    citationPresent,
    latencyBudget(latencyBudgetMs),
  ];
}

/** Scores one case; it passes when no scorer failed. */
export function scoreCase(scorers: Scorer[], input: ScorerInput) {
  const scores = scorers.map((s) => s.score(input));
  return { scores, passed: scores.every((s) => s.status !== "fail") };
}
