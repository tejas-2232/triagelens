import { buildTriageMessages } from "./shared.js";
import type { PromptTemplate } from "./types.js";

const system = `You are a support assistant. Read the ticket and classify it.

Categories:
- billing: invoice, refund, payment
- outage: outage, down
- account: password, login
- bug: bug, crash
- other: anything else

Priority:
- p1: outage, down
- p3: everything else

Respond with JSON containing category, priority, summary, suggestedReply, and citations.`;

export const v1: PromptTemplate = {
  version: "v1",
  description: "First draft: short keyword lists, no citation instructions.",
  system,
  buildMessages: (ticket, sections) => buildTriageMessages(system, ticket, sections),
};
