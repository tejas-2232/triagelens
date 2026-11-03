import { describe, expect, it } from "vitest";
import type { NewEvalResult, ScoreResult } from "../apps/api/src/evals/repository.js";
import { percentile, summarize } from "./summary.js";

function result(caseId: string, tags: string[], scores: ScoreResult[], latencyMs = 100): NewEvalResult {
  return {
    caseId,
    tags,
    subject: "s",
    body: "b",
    expected: { category: "billing", priority: "p2", citation: null },
    status: "succeeded",
    output: null,
    error: null,
    responseText: null,
    scores,
    passed: scores.every((s) => s.status !== "fail"),
    latencyMs,
    usage: { inputTokens: 10, outputTokens: 5 },
    costUsd: 0.000001,
    traceId: null,
  };
}

describe("percentile", () => {
  it("uses nearest rank", () => {
    const values = [400, 100, 300, 200, 500];
    expect(percentile(values, 50)).toBe(300);
    expect(percentile(values, 95)).toBe(500);
    expect(percentile(values, 0)).toBe(100);
  });

  it("is null for no values", () => {
    expect(percentile([], 50)).toBeNull();
  });
});

describe("summarize", () => {
  const summary = summarize([
    result("a", ["billing"], [
      { scorer: "category_match", status: "pass" },
      { scorer: "citation_present", status: "pass" },
    ], 100),
    result("b", ["billing", "hard"], [
      { scorer: "category_match", status: "fail" },
      { scorer: "citation_present", status: "skip" },
    ], 300),
    result("c", ["outage", "hard"], [
      { scorer: "category_match", status: "pass" },
      { scorer: "citation_present", status: "fail" },
    ], 200),
  ]);

  it("computes pass rates over applicable cases only", () => {
    expect(summary.scores).toEqual({ category_match: 0.6667, citation_present: 0.5, overall: 0.3333 });
  });

  it("counts passed cases per tag", () => {
    expect(summary.passedCases).toBe(1);
    expect(summary.byTag).toEqual({
      billing: { cases: 2, passed: 1 },
      hard: { cases: 2, passed: 0 },
      outage: { cases: 1, passed: 0 },
    });
  });

  it("totals usage and latency percentiles", () => {
    expect(summary.usage).toEqual({ inputTokens: 30, outputTokens: 15 });
    expect(summary.costUsd).toBe(0.000003);
    expect(summary.latencyP50Ms).toBe(200);
    expect(summary.latencyP95Ms).toBe(300);
  });

  it("omits scorers that were skipped for every case", () => {
    const allSkipped = summarize([result("a", ["other"], [{ scorer: "citation_present", status: "skip" }])]);
    expect(allSkipped.scores).toEqual({ overall: 1 });
  });
});
