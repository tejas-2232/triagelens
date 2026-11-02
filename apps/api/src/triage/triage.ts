import {
  SpanKind,
  SpanStatusCode,
  isSpanContextValid,
  trace,
  type Attributes,
  type Span,
} from "@opentelemetry/api";
import { getPrompt, type PromptVersion } from "../llm/prompts/index.js";
import {
  LlmProviderError,
  type LlmMessage,
  type LlmProvider,
  type LlmResponse,
  type LlmUsage,
} from "../llm/provider.js";
import { recordLlmCall } from "../telemetry/metrics.js";
import type { Retriever } from "./retrieval.js";
import { parseTriageOutput, type TriageOutput } from "./schema.js";

export type TriageStatus = "succeeded" | "invalid_output" | "provider_error";

export interface TriageOutcome {
  status: TriageStatus;
  promptVersion: PromptVersion;
  provider: string;
  model: string;
  output: TriageOutput | null;
  error: string | null;
  retrievedSections: string[];
  usage: LlmUsage;
  latencyMs: number;
  costUsd: number;
  /** Null when tracing is disabled. */
  traceId: string | null;
  /** Span id of the model call, for linking stored prompts to the trace. */
  llmSpanId: string | null;
  /** Unredacted; redact before storing. */
  messages: LlmMessage[];
  responseText: string | null;
}

export interface TriageDeps {
  provider: LlmProvider;
  retriever: Retriever;
}

const tracer = trace.getTracer("triagelens.triage");

function inSpan<T>(name: string, attributes: Attributes, fn: (span: Span) => T): T {
  return tracer.startActiveSpan(name, { attributes }, (span) => {
    try {
      return fn(span);
    } finally {
      span.end();
    }
  });
}

function ids(span: Span) {
  const context = span.spanContext();
  return isSpanContextValid(context)
    ? { traceId: context.traceId, spanId: context.spanId }
    : { traceId: null, spanId: null };
}

/**
 * Retrieval, prompt build, model call, and validation for one ticket, each in
 * its own span. Never throws for model failures; they come back as a
 * non-succeeded outcome.
 */
export function triageTicket(
  deps: TriageDeps,
  ticket: { subject: string; body: string },
  promptVersion: PromptVersion,
): Promise<TriageOutcome> {
  return tracer.startActiveSpan(
    "triage",
    { attributes: { "llm.prompt_version": promptVersion } },
    async (span) => {
      try {
        const outcome = await runTriage(deps, ticket, promptVersion, ids(span).traceId);
        span.setAttributes({ "triage.status": outcome.status });
        if (outcome.output) {
          span.setAttributes({
            "triage.category": outcome.output.category,
            "triage.priority": outcome.output.priority,
          });
        }
        if (outcome.status !== "succeeded") {
          span.setStatus({ code: SpanStatusCode.ERROR, message: outcome.error ?? outcome.status });
        }
        recordLlmCall(outcome);
        return outcome;
      } catch (err) {
        span.recordException(err as Error);
        span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
        throw err;
      } finally {
        span.end();
      }
    },
  );
}

async function runTriage(
  { provider, retriever }: TriageDeps,
  ticket: { subject: string; body: string },
  promptVersion: PromptVersion,
  traceId: string | null,
): Promise<TriageOutcome> {
  const retrieved = inSpan("kb.retrieve", { "kb.limit": 3 }, (span) => {
    const results = retriever.retrieve(`${ticket.subject}\n${ticket.body}`, 3);
    span.setAttributes({
      "kb.results": results.length,
      "kb.section_ids": results.map((r) => r.section.id),
      "kb.top_score": results[0]?.score ?? 0,
    });
    return results;
  });

  const messages = inSpan("prompt.build", { "llm.prompt_version": promptVersion }, (span) => {
    const built = getPrompt(promptVersion).buildMessages(
      ticket,
      retrieved.map(({ section }) => ({ id: section.id, text: section.text })),
    );
    span.setAttribute(
      "prompt.chars",
      built.reduce((sum, m) => sum + m.content.length, 0),
    );
    return built;
  });

  const base = {
    promptVersion,
    provider: provider.name,
    retrievedSections: retrieved.map(({ section }) => section.id),
    traceId,
    messages,
  };

  // The model span is ended with the provider's end time but only after
  // validation, so llm.output_valid can be recorded on it.
  const modelSpan = tracer.startSpan("llm.complete", {
    kind: SpanKind.CLIENT,
    attributes: {
      "llm.provider": provider.name,
      "llm.model": provider.defaultModel,
      "llm.prompt_version": promptVersion,
    },
  });
  const llmSpanId = ids(modelSpan).spanId;
  const started = performance.now();
  let response: LlmResponse;
  try {
    response = await provider.complete({ messages });
  } catch (err) {
    const latencyMs = Math.round(performance.now() - started);
    modelSpan.recordException(err as Error);
    modelSpan.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
    modelSpan.setAttributes({ "llm.latency_ms": latencyMs, "llm.output_valid": false });
    modelSpan.end();
    if (!(err instanceof LlmProviderError)) throw err;
    return {
      ...base,
      status: "provider_error",
      model: provider.defaultModel,
      output: null,
      error: err.message,
      usage: { inputTokens: 0, outputTokens: 0 },
      latencyMs,
      costUsd: 0,
      llmSpanId,
      responseText: null,
    };
  }
  const modelEnd = new Date();
  const latencyMs = Math.round(performance.now() - started);
  modelSpan.setAttributes({
    "llm.model": response.model,
    "llm.tokens.input": response.usage.inputTokens,
    "llm.tokens.output": response.usage.outputTokens,
    "llm.latency_ms": latencyMs,
    "llm.cost_usd": response.costUsd,
  });

  const parsed = inSpan("llm.validate_output", {}, (span) => {
    const result = parseTriageOutput(
      response.text,
      new Set(retriever.sections.map((s) => s.id)),
    );
    span.setAttribute("llm.output_valid", result.ok);
    if (!result.ok) span.setStatus({ code: SpanStatusCode.ERROR, message: result.error });
    return result;
  });
  modelSpan.setAttribute("llm.output_valid", parsed.ok);
  modelSpan.end(modelEnd);

  return {
    ...base,
    status: parsed.ok ? "succeeded" : "invalid_output",
    model: response.model,
    output: parsed.ok ? parsed.output : null,
    error: parsed.ok ? null : parsed.error,
    usage: response.usage,
    latencyMs,
    costUsd: response.costUsd,
    llmSpanId,
    responseText: response.text,
  };
}
