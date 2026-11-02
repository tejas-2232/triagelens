import { z } from "zod";

export const triageCategories = ["billing", "outage", "account", "bug", "other"] as const;
export const triagePriorities = ["p1", "p2", "p3"] as const;

export const triageOutputSchema = z.object({
  category: z.enum(triageCategories),
  priority: z.enum(triagePriorities),
  summary: z.string().trim().min(1).max(600),
  suggestedReply: z.string().trim().min(1).max(4000),
  citations: z
    .array(z.string().regex(/^kb\/[\w-]+\.md#section-\d+$/, "Expected kb/<file>.md#section-<n>"))
    .max(5),
});
export type TriageOutput = z.infer<typeof triageOutputSchema>;

export type ParseResult = { ok: true; output: TriageOutput } | { ok: false; error: string };

/**
 * Parses raw model text into a validated triage. Tolerates a markdown code
 * fence around the JSON; anything else that isn't valid is a failure.
 */
export function parseTriageOutput(text: string, knownCitations: ReadonlySet<string>): ParseResult {
  const json = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text)?.[1] ?? text;

  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, error: "Model output is not valid JSON" };
  }

  const result = triageOutputSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    return { ok: false, error: `Model output failed schema validation: ${issues.join("; ")}` };
  }

  const unknown = result.data.citations.filter((c) => !knownCitations.has(c));
  if (unknown.length) {
    return { ok: false, error: `Model cited unknown KB sections: ${unknown.join(", ")}` };
  }

  return { ok: true, output: result.data };
}
