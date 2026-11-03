import type { ExpectedTriage, ScoreResult } from "../../apps/api/src/evals/repository.js";
import type { TriageOutcome } from "../../apps/api/src/triage/triage.js";

export type { ScoreResult, ScoreStatus } from "../../apps/api/src/evals/repository.js";

export interface ScorerInput {
  expected: ExpectedTriage;
  outcome: Pick<TriageOutcome, "status" | "output" | "error" | "latencyMs">;
}

export interface Scorer {
  name: string;
  score(input: ScorerInput): ScoreResult;
}
