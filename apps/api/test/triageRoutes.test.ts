import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MockProvider } from "../src/llm/mockProvider.js";
import { createTestApp, testDb } from "./helpers.js";

const db = testDb();
const app = createTestApp({ db });

async function createTicket(target = app) {
  const res = await request(target).post("/api/tickets").send({
    subject: "Charged twice for my March invoice",
    body: "I see two identical charges on my card. Please refund the duplicate.",
    customerEmail: "dana@example.com",
  });
  return res.body.id as string;
}

beforeAll(async () => {
  await db.migrate.latest();
});

beforeEach(async () => {
  await db.raw("TRUNCATE tickets CASCADE");
});

afterAll(async () => {
  await db.destroy();
});

describe("POST /api/tickets/:id/triage", () => {
  it("triages with the default prompt and stores the result", async () => {
    const id = await createTicket();
    const res = await request(app).post(`/api/tickets/${id}/triage`);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      ticketId: id,
      status: "succeeded",
      promptVersion: "v2",
      provider: "mock",
      model: "mock-triage-1",
      error: null,
      traceId: null,
      result: {
        category: "billing",
        priority: "p2",
        citations: ["kb/refund-policy.md#section-2"],
      },
    });
    expect(res.body.retrievedSections).toContain("kb/refund-policy.md#section-2");
    expect(res.body.costUsd).toBeGreaterThan(0);

    const history = await request(app).get(`/api/tickets/${id}/triages`);
    expect(history.body.items).toEqual([res.body]);
  });

  it("uses the requested prompt version", async () => {
    const id = await createTicket();
    const res = await request(app).post(`/api/tickets/${id}/triage`).send({ promptVersion: "v1" });
    expect(res.body.promptVersion).toBe("v1");
    expect(res.body.result.citations).toEqual([]);
  });

  it("returns 502 and records invalid model output", async () => {
    const failing = createTestApp({ db, provider: new MockProvider({ invalidOutputRate: 1 }) });
    const id = await createTicket(failing);
    const res = await request(failing).post(`/api/tickets/${id}/triage`);
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ status: "invalid_output", result: null });
    expect(res.body.error).toMatch(/^Model output/);

    const history = await request(failing).get(`/api/tickets/${id}/triages`);
    expect(history.body.items).toHaveLength(1);
  });

  it("returns 502 and records provider errors", async () => {
    const failing = createTestApp({ db, provider: new MockProvider({ errorRate: 1 }) });
    const id = await createTicket(failing);
    const res = await request(failing).post(`/api/tickets/${id}/triage`);
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ status: "provider_error", result: null });
  });

  it("lists history newest first", async () => {
    const id = await createTicket();
    await request(app).post(`/api/tickets/${id}/triage`).send({ promptVersion: "v1" });
    await request(app).post(`/api/tickets/${id}/triage`).send({ promptVersion: "v3" });
    const history = await request(app).get(`/api/tickets/${id}/triages`);
    expect(history.body.items.map((t: { promptVersion: string }) => t.promptVersion)).toEqual([
      "v3",
      "v1",
    ]);
  });

  it("rejects unknown prompt versions", async () => {
    const id = await createTicket();
    const res = await request(app).post(`/api/tickets/${id}/triage`).send({ promptVersion: "v9" });
    expect(res.status).toBe(400);
    expect(res.body.issues[0].path).toEqual(["promptVersion"]);
  });

  it("returns 404 for unknown and malformed ticket ids", async () => {
    const unknown = "00000000-0000-4000-8000-000000000000";
    expect((await request(app).post(`/api/tickets/${unknown}/triage`)).status).toBe(404);
    expect((await request(app).post("/api/tickets/nope/triage")).status).toBe(404);
    expect((await request(app).get("/api/tickets/nope/triages")).status).toBe(404);
  });

  it("deletes triage history with the ticket", async () => {
    const id = await createTicket();
    await request(app).post(`/api/tickets/${id}/triage`);
    await request(app).delete(`/api/tickets/${id}`);
    expect(await db("triages").count({ count: "*" })).toEqual([{ count: "0" }]);
  });
});

describe("llm_calls", () => {
  it("stores the redacted prompt and response with the triage", async () => {
    const created = await request(app).post("/api/tickets").send({
      subject: "Refund please",
      body: "I was charged twice. Reach me at sam@corp.example or 415-555-0100.",
      customerEmail: "sam@example.com",
    });
    const res = await request(app).post(`/api/tickets/${created.body.id}/triage`);

    const [call] = await db("llm_calls").where({ triage_id: res.body.id });
    expect(call).toMatchObject({
      provider: "mock",
      model: "mock-triage-1",
      prompt_version: "v2",
      status: "succeeded",
      input_tokens: res.body.usage.inputTokens,
    });
    expect(call.request_messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    const stored = JSON.stringify(call.request_messages) + call.response_text;
    expect(stored).toContain("[EMAIL]");
    expect(stored).toContain("[PHONE]");
    expect(stored).not.toContain("sam@corp.example");
    expect(stored).not.toContain("415-555-0100");
  });

  it("stores the call for provider errors with no response", async () => {
    const failing = createTestApp({ db, provider: new MockProvider({ errorRate: 1 }) });
    const id = await createTicket(failing);
    const res = await request(failing).post(`/api/tickets/${id}/triage`);
    const [call] = await db("llm_calls").where({ triage_id: res.body.id });
    expect(call).toMatchObject({ status: "provider_error", response_text: null });
  });
});

describe("GET /metrics", () => {
  it("exposes HTTP and LLM metrics labeled by route pattern and prompt version", async () => {
    const id = await createTicket();
    await request(app).post(`/api/tickets/${id}/triage`).send({ promptVersion: "v3" });
    await request(app).post(`/api/tickets/${id}/triage`).send({ promptVersion: "v9" });

    const res = await request(app).get("/metrics");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/plain");
    const lines = res.text.split("\n");
    const has = (re: RegExp) => lines.some((l) => re.test(l));

    expect(
      has(/^llm_requests_total\{.*prompt_version="v3".*status="succeeded".*\} [1-9]/),
    ).toBe(true);
    expect(has(/^llm_tokens_total\{.*direction="input".*\} [1-9]/)).toBe(true);
    expect(has(/^llm_request_duration_seconds_bucket\{/)).toBe(true);
    expect(
      has(/^http_server_request_duration_seconds_count\{method="POST",route="\/api\/tickets\/:id\/triage",status_code="201"\}/),
    ).toBe(true);
    // Validation errors leave the router before the response ends; the route
    // label must still include the mount path.
    expect(
      has(/^http_server_request_duration_seconds_count\{method="POST",route="\/api\/tickets\/:id\/triage",status_code="400"\}/),
    ).toBe(true);
    expect(res.text).not.toContain(id);
  });
});

describe("GET /api/prompts", () => {
  it("lists prompt versions and the default", async () => {
    const res = await request(app).get("/api/prompts");
    expect(res.status).toBe(200);
    expect(res.body.defaultVersion).toBe("v2");
    expect(res.body.items.map((p: { version: string }) => p.version)).toEqual(["v1", "v2", "v3"]);
  });
});
