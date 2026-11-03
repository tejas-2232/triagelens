import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { triageCategories, triagePriorities } from "../apps/api/src/triage/schema.js";

export const datasetsDir = fileURLToPath(new URL("./datasets/", import.meta.url));
export const defaultDatasetPath = join(datasetsDir, "triage.jsonl");
/** Tickets never used to write or tune prompts, for scores on unseen data. */
export const holdoutDatasetPath = join(datasetsDir, "holdout.jsonl");

const evalCaseSchema = z.object({
  id: z.string().regex(/^[a-z]+(-[a-z]+)*-\d{2,}$/),
  subject: z.string().trim().min(1),
  body: z.string().trim().min(1),
  expected: z.object({
    category: z.enum(triageCategories),
    priority: z.enum(triagePriorities),
    citation: z.string().nullable(),
  }),
  tags: z.array(z.string().min(1)).min(1),
  source: z.discriminatedUnion("type", [
    z.object({ type: z.literal("handwritten") }),
    z.object({
      type: z.literal("polaris"),
      ticketId: z.string(),
      original: z.object({ topic: z.string(), type: z.string(), priority: z.string() }),
    }),
  ]),
});

export type EvalCase = z.infer<typeof evalCaseSchema>;

export interface Dataset {
  cases: EvalCase[];
  sha256: string;
}

/**
 * Loads a JSONL dataset and checks it is usable: valid shape, unique ids, and
 * every expected citation exists in the knowledge base.
 */
export function loadDataset(path: string, knownCitations: ReadonlySet<string>): Dataset {
  const text = readFileSync(path, "utf8");
  const errors: string[] = [];
  const cases: EvalCase[] = [];
  const ids = new Set<string>();

  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const where = `line ${i + 1}`;
    let data: unknown;
    try {
      data = JSON.parse(line);
    } catch {
      errors.push(`${where}: not valid JSON`);
      return;
    }
    const parsed = evalCaseSchema.safeParse(data);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`);
      errors.push(`${where}: ${issues.join("; ")}`);
      return;
    }
    const c = parsed.data;
    if (ids.has(c.id)) errors.push(`${where}: duplicate id ${c.id}`);
    ids.add(c.id);
    if (c.expected.citation && !knownCitations.has(c.expected.citation)) {
      errors.push(`${where} (${c.id}): unknown citation ${c.expected.citation}`);
    }
    cases.push(c);
  });

  if (!cases.length && !errors.length) errors.push("dataset is empty");
  if (errors.length) throw new Error(`Invalid dataset ${path}:\n  ${errors.join("\n  ")}`);
  return { cases, sha256: createHash("sha256").update(text).digest("hex") };
}
