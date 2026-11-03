import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { triageCategories } from "../apps/api/src/triage/schema.js";
import { loadKnowledgeBase } from "../apps/api/src/triage/retrieval.js";
import { defaultDatasetPath, holdoutDatasetPath, loadDataset, type EvalCase } from "./dataset.js";

const knownCitations = new Set(loadKnowledgeBase().map((s) => s.id));

const validCase = {
  id: "billing-01",
  subject: "Charged twice",
  body: "I was charged twice this month.",
  expected: { category: "billing", priority: "p2", citation: "kb/refund-policy.md#section-2" },
  tags: ["billing"],
  source: { type: "handwritten" },
};

function writeDataset(lines: unknown[]): string {
  const path = join(mkdtempSync(join(tmpdir(), "evals-")), "cases.jsonl");
  writeFileSync(path, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n"));
  return path;
}

describe.each([
  { name: "golden", path: defaultDatasetPath, minCases: 50 },
  { name: "holdout", path: holdoutDatasetPath, minCases: 30 },
])("$name dataset", ({ path, minCases }) => {
  const { cases } = loadDataset(path, knownCitations);

  it("loads with valid labels and known citations", () => {
    expect(cases.length).toBeGreaterThanOrEqual(minCases);
  });

  it("covers every category and tags each case with its category", () => {
    for (const category of triageCategories) {
      expect(cases.filter((c) => c.expected.category === category).length).toBeGreaterThanOrEqual(5);
    }
    for (const c of cases) expect(c.tags[0]).toBe(c.expected.category);
  });
});

describe("holdout dataset vs golden", () => {
  const golden = loadDataset(defaultDatasetPath, knownCitations).cases;
  const holdout = loadDataset(holdoutDatasetPath, knownCitations).cases;
  const polarisIds = (cases: EvalCase[]) =>
    cases.flatMap((c) => (c.source.type === "polaris" ? [c.source.ticketId] : []));
  const words = (c: EvalCase) => new Set(`${c.subject} ${c.body}`.toLowerCase().match(/[a-z0-9]+/g));

  it("shares no case ids or source tickets", () => {
    const goldenIds = new Set(golden.map((c) => c.id));
    expect(holdout.filter((c) => goldenIds.has(c.id))).toEqual([]);
    const goldenSources = new Set(polarisIds(golden));
    expect(polarisIds(holdout).filter((id) => goldenSources.has(id))).toEqual([]);
  });

  it("has no near-duplicate tickets", () => {
    const goldenWords = golden.map((c) => ({ id: c.id, words: words(c) }));
    const nearDuplicates = holdout.flatMap((h) => {
      const hw = words(h);
      return goldenWords
        .filter((g) => {
          const shared = [...hw].filter((w) => g.words.has(w)).length;
          return shared / (hw.size + g.words.size - shared) >= 0.4;
        })
        .map((g) => `${h.id} ~ ${g.id}`);
    });
    expect(nearDuplicates).toEqual([]);
  });
});

describe("loadDataset", () => {
  it("hashes the file contents", () => {
    const a = loadDataset(writeDataset([validCase]), knownCitations);
    const b = loadDataset(writeDataset([validCase]), knownCitations);
    expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(a.sha256).toBe(b.sha256);
  });

  it("reports every problem with its line number", () => {
    const path = writeDataset([
      validCase,
      "{not json",
      { ...validCase, expected: { ...validCase.expected, category: "sales" } },
      { ...validCase, id: "billing-02", expected: { ...validCase.expected, citation: "kb/nope.md#section-1" } },
      validCase,
    ]);
    expect(() => loadDataset(path, knownCitations)).toThrow(
      /line 2: not valid JSON[\s\S]*line 3: expected\.category[\s\S]*line 4 \(billing-02\): unknown citation kb\/nope\.md#section-1[\s\S]*line 5: duplicate id billing-01/,
    );
  });

  it("rejects an empty file", () => {
    expect(() => loadDataset(writeDataset([""]), knownCitations)).toThrow(/dataset is empty/);
  });
});
