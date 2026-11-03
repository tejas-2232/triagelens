import type { TriageOutput } from "../../apps/api/src/triage/schema.js";
import type { ScorerInput } from "./types.js";

export const output: TriageOutput = {
  category: "billing",
  priority: "p2",
  summary: "Customer was charged twice.",
  suggestedReply: "We'll refund the duplicate charge.",
  citations: ["kb/refund-policy.md#section-2"],
};

export function input(overrides: {
  expected?: Partial<ScorerInput["expected"]>;
  outcome?: Partial<ScorerInput["outcome"]>;
} = {}): ScorerInput {
  return {
    expected: {
      category: "billing",
      priority: "p2",
      citation: "kb/refund-policy.md#section-2",
      ...overrides.expected,
    },
    outcome: { status: "succeeded", output, error: null, latencyMs: 300, ...overrides.outcome },
  };
}

export const invalidOutcome = {
  status: "invalid_output",
  output: null,
  error: "Model output is not valid JSON",
} as const;
