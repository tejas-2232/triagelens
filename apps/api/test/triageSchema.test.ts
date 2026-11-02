import { describe, expect, it } from "vitest";
import { parseTriageOutput } from "../src/triage/schema.js";

const known = new Set(["kb/refund-policy.md#section-2"]);
const valid = {
  category: "billing",
  priority: "p2",
  summary: "Customer was charged twice.",
  suggestedReply: "We'll refund the duplicate.",
  citations: ["kb/refund-policy.md#section-2"],
};

describe("parseTriageOutput", () => {
  it("accepts valid JSON", () => {
    expect(parseTriageOutput(JSON.stringify(valid), known)).toEqual({ ok: true, output: valid });
  });

  it("accepts JSON wrapped in a markdown fence", () => {
    const text = "```json\n" + JSON.stringify(valid) + "\n```";
    expect(parseTriageOutput(text, known).ok).toBe(true);
  });

  it("drops unexpected extra keys", () => {
    const result = parseTriageOutput(JSON.stringify({ ...valid, confidence: 0.9 }), known);
    expect(result).toEqual({ ok: true, output: valid });
  });

  it("rejects non-JSON text", () => {
    expect(parseTriageOutput("Sure! It's billing.", known)).toEqual({
      ok: false,
      error: "Model output is not valid JSON",
    });
  });

  it("rejects schema violations with field paths", () => {
    const result = parseTriageOutput(
      JSON.stringify({ ...valid, priority: "urgent", summary: undefined }),
      known,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("priority:");
      expect(result.error).toContain("summary:");
    }
  });

  it("rejects malformed and unknown citations", () => {
    const malformed = parseTriageOutput(JSON.stringify({ ...valid, citations: ["refunds"] }), known);
    expect(malformed.ok).toBe(false);

    const unknown = parseTriageOutput(
      JSON.stringify({ ...valid, citations: ["kb/made-up.md#section-9"] }),
      known,
    );
    expect(unknown).toEqual({
      ok: false,
      error: "Model cited unknown KB sections: kb/made-up.md#section-9",
    });
  });
});
