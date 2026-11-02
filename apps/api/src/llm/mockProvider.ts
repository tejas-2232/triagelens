import { setTimeout as sleep } from "node:timers/promises";
import {
  LlmProviderError,
  type LlmProvider,
  type LlmRequest,
  type LlmResponse,
} from "./provider.js";

export interface MockProviderOptions {
  model?: string;
  latencyMs?: number;
  latencyJitterMs?: number;
  /** Fraction of prompts, in [0, 1], that fail with a provider error. */
  errorRate?: number;
  /** Fraction of prompts, in [0, 1], that return output failing validation. */
  invalidOutputRate?: number;
}

const categories = ["billing", "outage", "account", "bug", "other"] as const;
const priorities = ["p1", "p2", "p3"] as const;

// Fake prices so cost attributes and dashboards have realistic numbers.
const usdPerMillionInputTokens = 0.15;
const usdPerMillionOutputTokens = 0.6;

/**
 * Deterministic stand-in for an LLM. It "follows" the prompt by reading the
 * keyword rules written into the system prompt (lines like
 * `- billing: refund, invoice`) and the KB excerpt ids in the user message, so
 * editing a prompt changes its output the way it would with a real model.
 * The same prompt always produces the same output, latency, and failures.
 */
export class MockProvider implements LlmProvider {
  readonly name = "mock";
  readonly defaultModel: string;

  constructor(private readonly options: MockProviderOptions = {}) {
    this.defaultModel = options.model ?? "mock-triage-1";
  }

  async complete(request: LlmRequest): Promise<LlmResponse> {
    const system = contentOf(request, "system");
    const user = contentOf(request, "user");
    const fingerprint = `${system}\n${user}`;

    const { latencyMs = 0, latencyJitterMs = 0, errorRate = 0, invalidOutputRate = 0 } =
      this.options;
    const delay = latencyMs + Math.round(hashUnit(fingerprint, "latency") * latencyJitterMs);
    if (delay > 0) await sleep(delay);

    if (hashUnit(fingerprint, "error") < errorRate) {
      throw new LlmProviderError("Mock provider simulated an upstream 503", this.name);
    }

    const text =
      hashUnit(fingerprint, "invalid") < invalidOutputRate
        ? invalidOutput(fingerprint)
        : JSON.stringify(triage(system, user));

    const usage = { inputTokens: estimateTokens(fingerprint), outputTokens: estimateTokens(text) };
    return {
      text,
      provider: this.name,
      model: request.model ?? this.defaultModel,
      usage,
      costUsd:
        (usage.inputTokens * usdPerMillionInputTokens +
          usage.outputTokens * usdPerMillionOutputTokens) /
        1_000_000,
    };
  }
}

function contentOf(request: LlmRequest, role: "system" | "user"): string {
  return request.messages
    .filter((m) => m.role === role)
    .map((m) => m.content)
    .join("\n");
}

function triage(system: string, user: string) {
  const rawTicket = /<ticket>([\s\S]*?)<\/ticket>/.exec(user)?.[1] ?? user;
  const ticket = normalize(rawTicket);
  const kbIds = [...user.matchAll(/<kb id="([^"]+)">/g)].map((m) => m[1]!);

  let category: (typeof categories)[number] = "other";
  let bestHits = 0;
  for (const rule of parseRules(system, categories)) {
    const hits = countHits(ticket, rule.keywords);
    if (hits > bestHits) {
      bestHits = hits;
      category = rule.label;
    }
  }

  const priorityRules = parseRules(system, priorities);
  const priority =
    priorityRules
      .filter((r) => r.label !== "p3")
      .sort((a, b) => a.label.localeCompare(b.label))
      .find((r) => countHits(ticket, r.keywords) > 0)?.label ?? "p3";

  const subject = /Subject:\s*(.+)/.exec(rawTicket)?.[1]?.trim() ?? "the issue";
  const message = rawTicket.split(/\nMessage:\s*/)[1]?.trim() ?? "";
  const firstSentence = message.split(/(?<=[.!?])\s/)[0] ?? "";
  const citations = /\bcite\b/i.test(system) ? kbIds.slice(0, 1) : [];

  return {
    category,
    priority,
    summary: clip(`Customer reports: ${subject}. ${firstSentence}`, 400),
    suggestedReply: replies[category],
    citations,
  };
}

const replies: Record<(typeof categories)[number], string> = {
  billing:
    "Thanks for reaching out about your bill. I'm reviewing the charges on your account now and will correct anything that doesn't match your invoice.",
  outage:
    "Thanks for letting us know. We're investigating an incident affecting the service and will post updates on our status page until it's resolved.",
  account:
    "Thanks for getting in touch. I can help you get back into your account; I'll walk you through the next steps once I've verified your identity.",
  bug: "Thanks for the report. I've passed the details to our engineering team and will follow up with a fix or workaround.",
  other:
    "Thanks for your message. I've routed it to the right team and we'll get back to you shortly.",
};

function parseRules<L extends string>(system: string, labels: readonly L[]) {
  const rules: { label: L; keywords: string[] }[] = [];
  for (const line of system.split("\n")) {
    const match = /^\s*-\s*([a-z0-9]+)\s*:\s*(.+)$/i.exec(line);
    const label = match?.[1]?.toLowerCase() as L | undefined;
    if (!match || !label || !labels.includes(label)) continue;
    rules.push({
      label,
      keywords: match[2]!
        .split(",")
        .map((k) => normalize(k).trim())
        .filter(Boolean),
    });
  }
  return rules;
}

function countHits(text: string, keywords: string[]): number {
  // Allow short suffixes so "charge" matches "charged" and "charges".
  return keywords.filter((k) =>
    new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\w{0,2}\\b`).test(text),
  ).length;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[\u2018\u2019]/g, "'");
}

function invalidOutput(fingerprint: string): string {
  const variants = [
    "Sure! Here's my triage of this ticket: it looks like a billing problem.",
    JSON.stringify({
      category: "billing",
      priority: "urgent",
      summary: "Customer needs help.",
      suggestedReply: "We'll look into it.",
      citations: [],
    }),
    JSON.stringify({ category: "bug", priority: "p2", citations: [] }),
  ];
  return variants[Math.floor(hashUnit(fingerprint, "variant") * variants.length)]!;
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** FNV-1a hash of `salt:text`, mapped to [0, 1). */
function hashUnit(text: string, salt: string): number {
  let hash = 0x811c9dc5;
  for (const char of `${salt}:${text}`) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 2 ** 32;
}
