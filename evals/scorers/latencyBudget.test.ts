import { describe, expect, it } from "vitest";
import { input, invalidOutcome } from "./fixtures.js";
import { latencyBudget } from "./latencyBudget.js";

describe("latencyBudget", () => {
  const scorer = latencyBudget(500);

  it("passes at or under the budget", () => {
    expect(scorer.score(input({ outcome: { latencyMs: 500 } })).status).toBe("pass");
  });

  it("fails over the budget", () => {
    expect(scorer.score(input({ outcome: { latencyMs: 501 } }))).toEqual({
      scorer: "latency_budget",
      status: "fail",
      detail: "501ms > 500ms budget",
    });
  });

  it("scores latency even when the output is invalid", () => {
    expect(scorer.score(input({ outcome: { ...invalidOutcome, latencyMs: 100 } })).status).toBe("pass");
  });
});
