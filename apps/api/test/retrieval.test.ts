import { describe, expect, it } from "vitest";
import { createRetriever, loadKnowledgeBase, tokenize } from "../src/triage/retrieval.js";

const sections = loadKnowledgeBase();
const retriever = createRetriever(sections);
const top = (query: string) => retriever.retrieve(query, 1)[0]?.section.id;

describe("loadKnowledgeBase", () => {
  it("splits docs into numbered ## sections", () => {
    const refund = sections.filter((s) => s.id.startsWith("kb/refund-policy.md"));
    expect(refund.map((s) => s.id)).toEqual([
      "kb/refund-policy.md#section-1",
      "kb/refund-policy.md#section-2",
      "kb/refund-policy.md#section-3",
      "kb/refund-policy.md#section-4",
    ]);
    expect(refund[1]).toMatchObject({
      title: "Refund policy",
      heading: "Duplicate or incorrect charges",
    });
    expect(refund[1]!.text.startsWith("## Duplicate or incorrect charges")).toBe(true);
  });
});

describe("retriever", () => {
  it.each([
    ["Charged twice for my March invoice", "kb/refund-policy.md#section-2"],
    ["Dashboard returns 502 Bad Gateway for everyone on our team", "kb/incident-response.md#section-1"],
    ["Webhook deliveries delayed by 20 minutes", "kb/incident-response.md#section-4"],
    ["Password reset email never arrives", "kb/account-access.md#section-1"],
    ["CSV export drops rows with accented names", "kb/bug-reports.md#section-2"],
    ["Do you offer a nonprofit discount for charities?", "kb/pricing-and-plans.md#section-2"],
  ])("ranks the right section first for %j", (query, expected) => {
    expect(top(query)).toBe(expected);
  });

  it("returns nothing for queries with no overlap", () => {
    expect(retriever.retrieve("zzz qqq")).toEqual([]);
  });

  it("respects the limit", () => {
    expect(retriever.retrieve("refund invoice charge card", 2)).toHaveLength(2);
  });
});

describe("tokenize", () => {
  it("lowercases, drops stopwords, and stems simple suffixes", () => {
    expect(tokenize("The Webhooks were DELAYED")).toEqual(["webhook", "delay"]);
  });
});
