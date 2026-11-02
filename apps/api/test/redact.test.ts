import { describe, expect, it } from "vitest";
import { redactPii } from "../src/llm/redact.js";

describe("redactPii", () => {
  it.each([
    ["Write to jo.smith+billing@corp.example today", "Write to [EMAIL] today"],
    ["Card 4111 1111 1111 1111 was charged", "Card [CARD] was charged"],
    ["Card 4111-1111-1111-1111", "Card [CARD]"],
    ["SSN 123-45-6789", "SSN [SSN]"],
    ["Call +1 (415) 555-0100 or 415.555.0199", "Call [PHONE] or [PHONE]"],
    ["Blocked from 192.168.10.4", "Blocked from [IP]"],
  ])("redacts %j", (input, expected) => {
    expect(redactPii(input)).toBe(expected);
  });

  it("leaves ordinary text, times, amounts, and short numbers alone", () => {
    const text = "Since 9:40 UTC, 502 errors; invoice #4821 for $49.00, 3 of 12 seats.";
    expect(redactPii(text)).toBe(text);
  });
});
