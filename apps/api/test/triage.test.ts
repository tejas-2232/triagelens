import { describe, expect, it } from "vitest";
import { MockProvider } from "../src/llm/mockProvider.js";
import type { LlmProvider } from "../src/llm/provider.js";
import { triageTicket } from "../src/triage/triage.js";
import { retriever } from "./helpers.js";

const provider = new MockProvider();
const outageTicket = {
  subject: "Dashboard returns 502 for everyone on our team",
  body: "Since about 9:40 UTC nobody on our team can load the dashboard. We just get a 502 Bad Gateway page.",
};

describe("triageTicket", () => {
  it("triages with v2 and cites the retrieved section", async () => {
    const outcome = await triageTicket({ provider, retriever }, outageTicket, "v2");
    expect(outcome).toMatchObject({
      status: "succeeded",
      promptVersion: "v2",
      provider: "mock",
      model: "mock-triage-1",
      error: null,
      output: {
        category: "outage",
        priority: "p1",
        citations: ["kb/incident-response.md#section-1"],
      },
    });
    expect(outcome.retrievedSections[0]).toBe("kb/incident-response.md#section-1");
    expect(outcome.usage.inputTokens).toBeGreaterThan(0);
  });

  it("v3 mislabels outages as bugs", async () => {
    const outcome = await triageTicket({ provider, retriever }, outageTicket, "v3");
    expect(outcome.output).toMatchObject({ category: "bug", priority: "p3" });
  });

  it("v1 does not cite the knowledge base", async () => {
    const outcome = await triageTicket({ provider, retriever }, outageTicket, "v1");
    expect(outcome.status).toBe("succeeded");
    expect(outcome.output?.citations).toEqual([]);
  });

  it("records invalid output as a failure instead of throwing", async () => {
    const outcome = await triageTicket(
      { provider: new MockProvider({ invalidOutputRate: 1 }), retriever },
      outageTicket,
      "v2",
    );
    expect(outcome.status).toBe("invalid_output");
    expect(outcome.output).toBeNull();
    expect(outcome.error).toMatch(/^Model output/);
    expect(outcome.usage.outputTokens).toBeGreaterThan(0);
  });

  it("records provider errors as a failure instead of throwing", async () => {
    const outcome = await triageTicket(
      { provider: new MockProvider({ errorRate: 1 }), retriever },
      outageTicket,
      "v2",
    );
    expect(outcome).toMatchObject({
      status: "provider_error",
      output: null,
      error: "Mock provider simulated an upstream 503",
      costUsd: 0,
    });
  });

  it("rethrows unexpected errors", async () => {
    const broken: LlmProvider = {
      name: "broken",
      defaultModel: "x",
      complete: () => Promise.reject(new TypeError("bug in our code")),
    };
    await expect(triageTicket({ provider: broken, retriever }, outageTicket, "v2")).rejects.toThrow(
      TypeError,
    );
  });
});
