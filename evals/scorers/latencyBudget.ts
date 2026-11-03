import type { Scorer } from "./types.js";

/** Passes when the model call finished within `budgetMs`, whatever its outcome. */
export function latencyBudget(budgetMs: number): Scorer {
  const name = "latency_budget";
  return {
    name,
    score({ outcome }) {
      return outcome.latencyMs <= budgetMs
        ? { scorer: name, status: "pass" }
        : { scorer: name, status: "fail", detail: `${outcome.latencyMs}ms > ${budgetMs}ms budget` };
    },
  };
}
