// Order matters: card numbers before phone numbers so long digit runs aren't
// half-matched as phones.
const patterns: [RegExp, string][] = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]"],
  [/\b(?:\d[ -]?){12,18}\d\b/g, "[CARD]"],
  [/\b\d{3}-\d{2}-\d{4}\b/g, "[SSN]"],
  [/(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "[PHONE]"],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[IP]"],
];

/** Best-effort removal of common PII before prompts and responses are stored. */
export function redactPii(text: string): string {
  return patterns.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);
}
