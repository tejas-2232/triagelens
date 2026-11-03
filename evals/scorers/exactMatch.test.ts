import { describe, expect, it } from "vitest";
import { exactMatch } from "./exactMatch.js";
import { input, invalidOutcome, output } from "./fixtures.js";

describe("exactMatch", () => {
  it("names the scorer after the field", () => {
    expect(exactMatch("category").name).toBe("category_match");
    expect(exactMatch("priority").name).toBe("priority_match");
  });

  it("passes when the field matches", () => {
    expect(exactMatch("category").score(input())).toEqual({ scorer: "category_match", status: "pass" });
  });

  it("fails with expected and actual values on a mismatch", () => {
    const result = exactMatch("priority").score(
      input({ outcome: { output: { ...output, priority: "p3" } } }),
    );
    expect(result).toEqual({ scorer: "priority_match", status: "fail", detail: "expected p2, got p3" });
  });

  it("fails when there is no valid output", () => {
    expect(exactMatch("category").score(input({ outcome: invalidOutcome })).status).toBe("fail");
  });
});
