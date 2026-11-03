import { describe, expect, it } from "vitest";
import { input, invalidOutcome } from "./fixtures.js";
import { schemaValid } from "./schemaValid.js";

describe("schemaValid", () => {
  it("passes for a succeeded triage", () => {
    expect(schemaValid.score(input())).toEqual({ scorer: "schema_valid", status: "pass" });
  });

  it("fails with the validation error for invalid output", () => {
    expect(schemaValid.score(input({ outcome: invalidOutcome }))).toEqual({
      scorer: "schema_valid",
      status: "fail",
      detail: "invalid_output: Model output is not valid JSON",
    });
  });

  it("fails for provider errors", () => {
    const result = schemaValid.score(
      input({ outcome: { status: "provider_error", output: null, error: "upstream 503" } }),
    );
    expect(result.status).toBe("fail");
    expect(result.detail).toBe("provider_error: upstream 503");
  });
});
