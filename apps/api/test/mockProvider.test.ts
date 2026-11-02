import { describe, expect, it } from "vitest";
import { MockProvider } from "../src/llm/mockProvider.js";
import { LlmProviderError, type LlmMessage } from "../src/llm/provider.js";

const system = `Categories:
- billing: refund, invoice
- outage: 502, everyone
- other: anything else

Priority:
- p1: everyone
- p2: refund
- p3: anything else

Cite the KB.`;

function messages(ticket: string, kbIds: string[] = []): LlmMessage[] {
  const kb = kbIds.map((id) => `<kb id="${id}">\ntext\n</kb>`).join("\n");
  return [
    { role: "system", content: system },
    {
      role: "user",
      content: `<ticket>\nSubject: ${ticket}\nMessage:\nFirst sentence. Second one.\n</ticket>\n${kb}`,
    },
  ];
}

describe("MockProvider", () => {
  it("follows the keyword rules in the system prompt", async () => {
    const res = await new MockProvider().complete({
      messages: messages("502 for everyone", ["kb/a.md#section-1", "kb/b.md#section-2"]),
    });
    expect(JSON.parse(res.text)).toMatchObject({
      category: "outage",
      priority: "p1",
      summary: "Customer reports: 502 for everyone. First sentence.",
      citations: ["kb/a.md#section-1"],
    });
    expect(res.provider).toBe("mock");
    expect(res.usage.inputTokens).toBeGreaterThan(0);
    expect(res.costUsd).toBeGreaterThan(0);
  });

  it("matches short suffixes and falls back to other and p3", async () => {
    const provider = new MockProvider();
    const refund = JSON.parse((await provider.complete({ messages: messages("Refunds please") })).text);
    expect(refund).toMatchObject({ category: "billing", priority: "p2", citations: [] });

    const other = JSON.parse((await provider.complete({ messages: messages("Hello there") })).text);
    expect(other).toMatchObject({ category: "other", priority: "p3" });
  });

  it("is deterministic", async () => {
    const provider = new MockProvider({ latencyJitterMs: 0 });
    const a = await provider.complete({ messages: messages("Invoice wrong") });
    const b = await provider.complete({ messages: messages("Invoice wrong") });
    expect(a).toEqual(b);
  });

  it("simulates provider errors and invalid output at the configured rates", async () => {
    await expect(
      new MockProvider({ errorRate: 1 }).complete({ messages: messages("x") }),
    ).rejects.toBeInstanceOf(LlmProviderError);

    const invalid = await new MockProvider({ invalidOutputRate: 1 }).complete({
      messages: messages("Invoice wrong"),
    });
    const valid = await new MockProvider().complete({ messages: messages("Invoice wrong") });
    expect(invalid.text).not.toEqual(valid.text);
  });

  it("waits for the configured latency", async () => {
    const started = performance.now();
    await new MockProvider({ latencyMs: 50 }).complete({ messages: messages("x") });
    expect(performance.now() - started).toBeGreaterThanOrEqual(45);
  });
});
