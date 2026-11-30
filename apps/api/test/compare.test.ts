import { describe, expect, it } from "vitest";
import { compareRuns } from "../src/evals/compare.js";
import type { EvalResultRecord, EvalRunRecord } from "../src/evals/repository.js";

function run(id: string, scores: Record<string, number>, datasetSha256 = "a".repeat(64)): EvalRunRecord {
  return {
    id,
    status: "completed",
    promptVersion: id,
    provider: "mock",
    model: "mock-triage-1",
    dataset: "evals/datasets/triage.jsonl",
    datasetName: "triage",
    datasetSha256,
    caseCount: 0,
    latencyBudgetMs: 1000,
    gitSha: null,
    scores,
    passedCases: 0,
    usage: { inputTokens: 0, outputTokens: 0 },
    costUsd: 0,
    latencyP50Ms: null,
    latencyP95Ms: null,
    error: null,
    startedAt: new Date(),
    finishedAt: new Date(),
  };
}

function result(caseId: string, passed: boolean, subject = caseId): EvalResultRecord {
  return {
    id: `${caseId}-${passed}`,
    runId: "r",
    caseId,
    tags: ["billing"],
    subject,
    body: "body",
    expected: { category: "billing", priority: "p2", citation: null },
    status: "succeeded",
    output: null,
    error: null,
    responseText: null,
    scores: [],
    passed,
    latencyMs: 100,
    usage: { inputTokens: 1, outputTokens: 1 },
    costUsd: 0,
    traceId: null,
    createdAt: new Date(),
  };
}

describe("compareRuns", () => {
  const base = run("v2", { overall: 0.5, category_match: 0.75 });
  const head = run("v3", { category_match: 0.5, overall: 0.25, priority_match: 1 });
  const comparison = compareRuns(
    base,
    [result("a", true), result("b", false), result("c", true), result("d", false), result("e", true)],
    head,
    [result("a", true), result("b", true), result("c", false), result("d", false), result("f", false, "new")],
  );

  it("classifies each case and sorts changes first", () => {
    expect(comparison.cases.map((c) => [c.caseId, c.change])).toEqual([
      ["c", "regressed"],
      ["b", "fixed"],
      ["d", "still_failing"],
      ["f", "added"],
      ["e", "removed"],
      ["a", "still_passing"],
    ]);
    expect(comparison.counts).toEqual({
      regressed: 1,
      fixed: 1,
      still_failing: 1,
      added: 1,
      removed: 1,
      still_passing: 1,
    });
  });

  it("keeps both sides of each case, null where missing", () => {
    const added = comparison.cases.find((c) => c.caseId === "f")!;
    expect(added.base).toBeNull();
    expect(added.head?.passed).toBe(false);
    expect(added.subject).toBe("new");
    expect(comparison.cases.find((c) => c.caseId === "e")!.head).toBeNull();
  });

  it("reports score deltas with overall last", () => {
    expect(comparison.scores).toEqual([
      { scorer: "category_match", base: 0.75, head: 0.5, delta: -0.25 },
      { scorer: "priority_match", base: null, head: 1, delta: null },
      { scorer: "overall", base: 0.5, head: 0.25, delta: -0.25 },
    ]);
  });

  it("flags runs on different dataset contents", () => {
    expect(comparison.sameDataset).toBe(true);
    expect(compareRuns(base, [], run("x", {}, "b".repeat(64)), []).sameDataset).toBe(false);
  });
});
