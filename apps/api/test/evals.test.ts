import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createEvalRepository, type NewEvalResult, type NewEvalRun } from "../src/evals/repository.js";
import { setEvalScoreSource } from "../src/telemetry/metrics.js";
import { createTestApp, testDb } from "./helpers.js";

const db = testDb();
const evals = createEvalRepository(db);

const run: NewEvalRun = {
  promptVersion: "v2",
  provider: "mock",
  model: "mock-triage-1",
  dataset: "evals/datasets/triage.jsonl",
  datasetSha256: "a".repeat(64),
  caseCount: 1,
  latencyBudgetMs: 1000,
  gitSha: null,
};

const result: NewEvalResult = {
  caseId: "billing-01",
  tags: ["billing"],
  subject: "Charged twice",
  body: "Charged twice, email me at dana@example.com",
  expected: { category: "billing", priority: "p2", citation: "kb/refund-policy.md#section-2" },
  status: "succeeded",
  output: {
    category: "billing",
    priority: "p2",
    summary: "Duplicate charge.",
    suggestedReply: "Refunding it.",
    citations: ["kb/refund-policy.md#section-2"],
  },
  error: null,
  responseText: '{"summary": "reply to dana@example.com"}',
  scores: [{ scorer: "category_match", status: "pass" }],
  passed: true,
  latencyMs: 250,
  usage: { inputTokens: 100, outputTokens: 50 },
  costUsd: 0.0000456,
  traceId: "0af7651916cd43dd8448eb211c80319c",
};

const summary = (scores: Record<string, number>) => ({
  scores,
  passedCases: 1,
  usage: { inputTokens: 100, outputTokens: 50 },
  costUsd: 0.0000456,
  latencyP50Ms: 250,
  latencyP95Ms: 250,
});

beforeAll(async () => {
  await db.migrate.latest();
});

beforeEach(async () => {
  await db.raw("TRUNCATE eval_runs CASCADE");
});

afterEach(() => {
  setEvalScoreSource(undefined);
});

afterAll(async () => {
  await db.destroy();
});

describe("eval repository", () => {
  it("stores a run and its results, redacting the raw response", async () => {
    const created = await evals.createRun(run);
    expect(created).toMatchObject({ ...run, status: "running", scores: {}, finishedAt: null });

    await evals.insertResult(created.id, result);
    const completed = await evals.completeRun(created.id, summary({ category_match: 1, overall: 1 }));
    expect(completed).toMatchObject({
      status: "completed",
      scores: { category_match: 1, overall: 1 },
      passedCases: 1,
      costUsd: 0.0000456,
      latencyP95Ms: 250,
    });
    expect(completed.finishedAt).toBeInstanceOf(Date);

    const [row] = await db("eval_results").where({ run_id: created.id });
    expect(row).toMatchObject({
      case_id: "billing-01",
      tags: ["billing"],
      expected: result.expected,
      output: result.output,
      scores: result.scores,
      passed: true,
      trace_id: result.traceId,
      response_text: '{"summary": "reply to [EMAIL]"}',
    });
  });

  it("rejects a duplicate case in the same run", async () => {
    const { id } = await evals.createRun(run);
    await evals.insertResult(id, result);
    await expect(evals.insertResult(id, result)).rejects.toThrow(/unique/);
  });

  it("marks failed runs with the error", async () => {
    const { id } = await evals.createRun(run);
    await evals.failRun(id, "provider exploded");
    const [row] = await db("eval_runs").where({ id });
    expect(row).toMatchObject({ status: "failed", error: "provider exploded" });
  });

  it("returns the latest completed scores per dataset and prompt version", async () => {
    const older = await evals.createRun(run);
    await evals.completeRun(older.id, summary({ overall: 0.5 }));
    const newer = await evals.createRun(run);
    await evals.completeRun(newer.id, summary({ overall: 0.9 }));
    await evals.createRun(run); // still running, ignored
    const v3 = await evals.createRun({ ...run, promptVersion: "v3" });
    await evals.completeRun(v3.id, summary({ overall: 0.4 }));
    const holdout = await evals.createRun({ ...run, dataset: "evals/datasets/holdout.jsonl" });
    await evals.completeRun(holdout.id, summary({ overall: 0.7 }));

    expect(await evals.latestScores()).toEqual([
      { dataset: "evals/datasets/holdout.jsonl", promptVersion: "v2", scores: { overall: 0.7 } },
      { dataset: "evals/datasets/triage.jsonl", promptVersion: "v2", scores: { overall: 0.9 } },
      { dataset: "evals/datasets/triage.jsonl", promptVersion: "v3", scores: { overall: 0.4 } },
    ]);
  });
});

describe("eval_score metric", () => {
  it("exposes the latest scores on /metrics, labeled by dataset name", async () => {
    const { id } = await evals.createRun(run);
    await evals.completeRun(id, summary({ category_match: 0.75, overall: 0.5 }));
    const holdout = await evals.createRun({ ...run, dataset: "evals/datasets/holdout.jsonl" });
    await evals.completeRun(holdout.id, summary({ overall: 0.25 }));
    setEvalScoreSource(() => evals.latestScores());

    const res = await request(createTestApp({ db })).get("/metrics");
    expect(res.text).toContain(
      'eval_score{dataset="triage",prompt_version="v2",scorer="category_match"} 0.75',
    );
    expect(res.text).toContain('eval_score{dataset="triage",prompt_version="v2",scorer="overall"} 0.5');
    expect(res.text).toContain('eval_score{dataset="holdout",prompt_version="v2",scorer="overall"} 0.25');
  });

  it("keeps /metrics working when scores cannot be loaded", async () => {
    setEvalScoreSource(() => Promise.reject(new Error("db down")));
    const res = await request(createTestApp({ db })).get("/metrics");
    expect(res.status).toBe(200);
    expect(res.text).toContain("llm_requests_total");
  });
});

describe("eval routes", () => {
  const app = createTestApp({ db });

  async function completedRun(overrides: Partial<NewEvalRun>, passed: boolean) {
    const created = await evals.createRun({ ...run, ...overrides });
    await evals.insertResult(created.id, { ...result, passed });
    await evals.insertResult(created.id, { ...result, caseId: "outage-01", passed: true });
    await evals.completeRun(created.id, summary({ overall: passed ? 1 : 0.5 }));
    return created.id;
  }

  it("lists runs newest first, filtered by dataset name and prompt version", async () => {
    const first = await completedRun({}, true);
    const second = await completedRun({ promptVersion: "v3" }, false);
    const holdout = await completedRun({ dataset: "evals/datasets/holdout.jsonl" }, true);

    const all = await request(app).get("/api/evals/runs");
    expect(all.status).toBe(200);
    expect(all.body.items.map((r: { id: string }) => r.id)).toEqual([holdout, second, first]);
    expect(all.body.items[0]).toMatchObject({ datasetName: "holdout", status: "completed" });

    const triage = await request(app).get("/api/evals/runs?dataset=triage");
    expect(triage.body.items.map((r: { id: string }) => r.id)).toEqual([second, first]);

    const v3 = await request(app).get("/api/evals/runs?dataset=triage&promptVersion=v3&limit=1");
    expect(v3.body.items.map((r: { id: string }) => r.id)).toEqual([second]);
  });

  it("rejects an invalid dataset filter", async () => {
    const res = await request(app).get("/api/evals/runs?dataset=../etc");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("validation_error");
  });

  it("returns a run with its results ordered by case id", async () => {
    const id = await completedRun({}, true);
    const res = await request(app).get(`/api/evals/runs/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.run).toMatchObject({ id, promptVersion: "v2", scores: { overall: 1 } });
    expect(res.body.results.map((r: { caseId: string }) => r.caseId)).toEqual([
      "billing-01",
      "outage-01",
    ]);
    expect(res.body.results[0]).toMatchObject({
      expected: result.expected,
      output: result.output,
      traceId: result.traceId,
    });
  });

  it("404s for unknown or malformed run ids", async () => {
    expect((await request(app).get(`/api/evals/runs/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await request(app).get("/api/evals/runs/not-a-uuid")).status).toBe(404);
  });

  it("compares two runs case by case", async () => {
    const base = await completedRun({}, true);
    const head = await completedRun({ promptVersion: "v3" }, false);
    const res = await request(app).get(`/api/evals/compare?base=${base}&head=${head}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      base: { id: base },
      head: { id: head },
      sameDataset: true,
      counts: { regressed: 1, still_passing: 1, fixed: 0 },
      scores: [{ scorer: "overall", base: 1, head: 0.5, delta: -0.5 }],
    });
    expect(res.body.cases[0]).toMatchObject({
      caseId: "billing-01",
      change: "regressed",
      base: { passed: true },
      head: { passed: false },
    });
  });

  it("validates compare parameters", async () => {
    const id = await completedRun({}, true);
    expect((await request(app).get(`/api/evals/compare?base=${id}`)).status).toBe(400);
    const missing = await request(app).get(`/api/evals/compare?base=${id}&head=${crypto.randomUUID()}`);
    expect(missing.status).toBe(404);
    expect(missing.body.message).toBe("Head eval run not found");
  });
});
