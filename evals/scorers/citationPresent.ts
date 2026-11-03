import type { Scorer } from "./types.js";

const name = "citation_present";

/** Passes when the expected KB section is among the citations. Skipped for cases with none. */
export const citationPresent: Scorer = {
  name,
  score({ expected, outcome }) {
    if (!expected.citation) return { scorer: name, status: "skip", detail: "no KB section expected" };
    if (!outcome.output) return { scorer: name, status: "fail", detail: "no valid output" };
    const cited = outcome.output.citations;
    return cited.includes(expected.citation)
      ? { scorer: name, status: "pass" }
      : {
          scorer: name,
          status: "fail",
          detail: `expected ${expected.citation}, cited ${cited.length ? cited.join(", ") : "nothing"}`,
        };
  },
};
