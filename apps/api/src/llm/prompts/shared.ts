import type { LlmMessage } from "../provider.js";
import type { PromptKbSection, PromptTicket } from "./types.js";

// Ticket text is customer-controlled; strip anything that looks like our
// delimiter tags so it can't break out of its block.
function stripTags(text: string): string {
  return text.replace(/<\/?(ticket|kb)\b[^>]*>/gi, "");
}

export function buildTriageMessages(
  system: string,
  ticket: PromptTicket,
  sections: PromptKbSection[],
): LlmMessage[] {
  const excerpts = sections.length
    ? sections.map((s) => `<kb id="${s.id}">\n${s.text}\n</kb>`).join("\n\n")
    : "none";

  const user = [
    "Triage this support ticket.",
    "",
    "<ticket>",
    `Subject: ${stripTags(ticket.subject)}`,
    "Message:",
    stripTags(ticket.body),
    "</ticket>",
    "",
    "Knowledge base excerpts:",
    excerpts,
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}
