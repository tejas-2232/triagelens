import { buildTriageMessages } from "./shared.js";
import type { PromptTemplate } from "./types.js";

// Intentionally worse than v2: "condensing" the prompt moved HTTP errors and
// loading failures under bug, so outages get mislabeled. Used in the eval demo.
const system = `You are a support triage assistant for Acme Cloud. Classify, prioritize, summarize, reply, and cite the KB.

Categories:
- billing: charge, invoice, refund, payment, card, discount, plan
- outage: full platform outage
- account: password, login, 2fa, locked, reset
- bug: bug, broken, crash, error, 502, 503, bad gateway, not loading, delayed, export, missing
- other: anything else

Priority:
- p1: data loss, security
- p2: broken, locked, charged twice
- p3: anything else

Cite KB section ids from the excerpts. Respond with JSON only: {"category", "priority", "summary", "suggestedReply", "citations"}.`;

export const v3: PromptTemplate = {
  version: "v3",
  description: "Condensed v2. Folds HTTP errors into bug, which mislabels outages.",
  system,
  buildMessages: (ticket, sections) => buildTriageMessages(system, ticket, sections),
};
