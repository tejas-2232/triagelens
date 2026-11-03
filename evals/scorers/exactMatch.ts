import type { Scorer } from "./types.js";

/** Passes when the model's `field` equals the expected value. */
export function exactMatch(field: "category" | "priority"): Scorer {
  const name = `${field}_match`;
  return {
    name,
    score({ expected, outcome }) {
      if (!outcome.output) return { scorer: name, status: "fail", detail: "no valid output" };
      const actual = outcome.output[field];
      return actual === expected[field]
        ? { scorer: name, status: "pass" }
        : { scorer: name, status: "fail", detail: `expected ${expected[field]}, got ${actual}` };
    },
  };
}
