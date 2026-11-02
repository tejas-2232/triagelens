import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface KbSection {
  /** Citation id, e.g. `kb/refund-policy.md#section-2`. */
  id: string;
  title: string;
  heading: string;
  text: string;
}

export interface RetrievedSection {
  section: KbSection;
  score: number;
}

export interface Retriever {
  readonly sections: readonly KbSection[];
  retrieve(query: string, limit?: number): RetrievedSection[];
}

// Same depth from src/triage and dist/triage, so this resolves to the repo
// root's kb/ in dev, tests, and the Docker image.
export const defaultKbDir = fileURLToPath(new URL("../../../../kb", import.meta.url));

/** Splits each markdown file into `##` sections, numbered from 1. */
export function loadKnowledgeBase(dir: string = defaultKbDir): KbSection[] {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort();
  return files.flatMap((file) => {
    const markdown = readFileSync(join(dir, file), "utf8");
    const title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? file;
    return markdown
      .split(/^(?=##\s)/m)
      .filter((chunk) => chunk.startsWith("## "))
      .map((chunk, i) => ({
        id: `kb/${file}#section-${i + 1}`,
        title,
        heading: chunk.slice(3, chunk.indexOf("\n")).trim(),
        text: chunk.trim(),
      }));
  });
}

const stopwords = new Set(
  "a an and are as at be but by can do does for from has have i if in into is it its my no not of on or our so than that the their them then there these they this to was we were what when which who will with you your".split(
    " ",
  ),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !stopwords.has(t))
    .map(stem);
}

function stem(token: string): string {
  for (const suffix of ["ing", "ed", "es", "s"]) {
    if (token.length > suffix.length + 3 && token.endsWith(suffix)) {
      return token.slice(0, -suffix.length);
    }
  }
  return token;
}

/** BM25 ranking over KB sections. */
export function createRetriever(sections: KbSection[]): Retriever {
  const k1 = 1.2;
  const b = 0.75;
  const docs = sections.map((section) => {
    const tokens = tokenize(`${section.title} ${section.text}`);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { section, tf, length: tokens.length };
  });
  const avgLength = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(docs.length, 1);
  const df = new Map<string, number>();
  for (const doc of docs) for (const t of doc.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const idf = (t: string) => {
    const n = df.get(t) ?? 0;
    return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
  };

  return {
    sections,
    retrieve(query, limit = 3) {
      const terms = [...new Set(tokenize(query))];
      return docs
        .map((doc) => {
          let score = 0;
          for (const t of terms) {
            const f = doc.tf.get(t);
            if (!f) continue;
            score += (idf(t) * f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / avgLength));
          }
          return { section: doc.section, score };
        })
        .filter((r) => r.score > 0)
        .sort((x, y) => y.score - x.score)
        .slice(0, limit);
    },
  };
}
