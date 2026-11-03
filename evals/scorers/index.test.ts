import { describe, expect, it } from "vitest";
import { input, output } from "./fixtures.js";
import { defaultScorers, scoreCase } from "./index.js";

describe("scoreCase", () => {
  const scorers = defaultScorers({ latencyBudgetMs: 1000 });

  it("runs every default scorer in order", () => {
    expect(scorers.map((s) => s.name)).toEqual([
      "schema_valid",
      "category_match",
      "priority_match",
      "citation_present",
      "latency_budget",
    ]);
  });

  it("passes a case when nothing fails, counting skips as neutral", () => {
    const { scores, passed } = scoreCase(scorers, input({ expected: { citation: null } }));
    expect(passed).toBe(true);
    expect(scores.find((s) => s.scorer === "citation_present")?.status).toBe("skip");
  });

  it("fails a case when any scorer fails", () => {
    const { passed } = scoreCase(scorers, input({ outcome: { output: { ...output, category: "bug" } } }));
    expect(passed).toBe(false);
  });
});
