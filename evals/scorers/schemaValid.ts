import type { Scorer } from "./types.js";

const name = "schema_valid";

/** Passes when the model returned output that parsed and matched the triage schema. */
export const schemaValid: Scorer = {
  name,
  score({ outcome }) {
    if (outcome.status === "succeeded") return { scorer: name, status: "pass" };
    return {
      scorer: name,
      status: "fail",
      detail: `${outcome.status}: ${outcome.error ?? "unknown error"}`,
    };
  },
};
