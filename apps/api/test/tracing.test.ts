import { SpanStatusCode, context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
  type ReadableSpan,
} from "@opentelemetry/sdk-trace";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { MockProvider } from "../src/llm/mockProvider.js";
import { triageTicket } from "../src/triage/triage.js";
import { retriever } from "./helpers.js";

const exporter = new InMemorySpanExporter();
const tracerProvider = new TracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter })],
});
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
trace.setGlobalTracerProvider(tracerProvider);

const ticket = {
  subject: "Dashboard returns 502 for everyone",
  body: "Nobody on our team can load the dashboard.",
};

function spansByName(): Record<string, ReadableSpan> {
  return Object.fromEntries(exporter.getFinishedSpans().map((s) => [s.name, s]));
}

const parentId = (span: ReadableSpan) => span.parentSpanContext?.spanId;

beforeEach(() => exporter.reset());
afterAll(() => tracerProvider.shutdown());

describe("triage tracing", () => {
  it("emits a triage span with retrieval, prompt, model, and validation children", async () => {
    const outcome = await triageTicket({ provider: new MockProvider(), retriever }, ticket, "v2");
    const spans = spansByName();
    const root = spans["triage"]!;

    expect(Object.keys(spans).sort()).toEqual(
      ["kb.retrieve", "llm.complete", "llm.validate_output", "prompt.build", "triage"].sort(),
    );
    for (const name of ["kb.retrieve", "prompt.build", "llm.complete", "llm.validate_output"]) {
      expect(parentId(spans[name]!)).toBe(root.spanContext().spanId);
    }

    expect(spans["llm.complete"]!.attributes).toMatchObject({
      "llm.provider": "mock",
      "llm.model": "mock-triage-1",
      "llm.prompt_version": "v2",
      "llm.tokens.input": outcome.usage.inputTokens,
      "llm.tokens.output": outcome.usage.outputTokens,
      "llm.latency_ms": outcome.latencyMs,
      "llm.cost_usd": outcome.costUsd,
      "llm.output_valid": true,
    });
    expect(root.attributes).toMatchObject({
      "triage.status": "succeeded",
      "triage.category": "outage",
      "triage.priority": "p1",
    });
    expect(outcome.traceId).toBe(root.spanContext().traceId);
    expect(outcome.llmSpanId).toBe(spans["llm.complete"]!.spanContext().spanId);
  });

  it("marks invalid output on the model span and errors the triage span", async () => {
    await triageTicket(
      { provider: new MockProvider({ invalidOutputRate: 1 }), retriever },
      ticket,
      "v2",
    );
    const spans = spansByName();
    expect(spans["llm.complete"]!.attributes["llm.output_valid"]).toBe(false);
    expect(spans["llm.validate_output"]!.status.code).toBe(SpanStatusCode.ERROR);
    expect(spans["triage"]!.status.code).toBe(SpanStatusCode.ERROR);
  });

  it("records provider errors on the model span", async () => {
    await triageTicket({ provider: new MockProvider({ errorRate: 1 }), retriever }, ticket, "v2");
    const spans = spansByName();
    expect(spans["llm.complete"]!.status).toEqual({
      code: SpanStatusCode.ERROR,
      message: "Mock provider simulated an upstream 503",
    });
    expect(spans["llm.complete"]!.events.map((e) => e.name)).toContain("exception");
    expect(spans["llm.validate_output"]).toBeUndefined();
  });
});
