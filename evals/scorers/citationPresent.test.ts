import { describe, expect, it } from "vitest";
import { citationPresent } from "./citationPresent.js";
import { input, invalidOutcome, output } from "./fixtures.js";

describe("citationPresent", () => {
  it("passes when the expected section is cited among others", () => {
    const result = citationPresent.score(
      input({
        outcome: {
          output: { ...output, citations: ["kb/refund-policy.md#section-3", "kb/refund-policy.md#section-2"] },
        },
      }),
    );
    expect(result).toEqual({ scorer: "citation_present", status: "pass" });
  });

  it("fails and lists what was cited instead", () => {
    const result = citationPresent.score(
      input({ outcome: { output: { ...output, citations: ["kb/pricing-and-plans.md#section-4"] } } }),
    );
    expect(result.status).toBe("fail");
    expect(result.detail).toBe(
      "expected kb/refund-policy.md#section-2, cited kb/pricing-and-plans.md#section-4",
    );
  });

  it("fails when nothing is cited", () => {
    const result = citationPresent.score(input({ outcome: { output: { ...output, citations: [] } } }));
    expect(result.detail).toBe("expected kb/refund-policy.md#section-2, cited nothing");
  });

  it("is skipped when the case expects no citation", () => {
    expect(citationPresent.score(input({ expected: { citation: null } })).status).toBe("skip");
  });

  it("fails when there is no valid output", () => {
    expect(citationPresent.score(input({ outcome: invalidOutcome })).status).toBe("fail");
  });
});
