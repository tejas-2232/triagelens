import { createApp, type AppDeps } from "../src/app.js";
import { createDb } from "../src/db/client.js";
import { MockProvider } from "../src/llm/mockProvider.js";
import { createRetriever, loadKnowledgeBase } from "../src/triage/retrieval.js";

export const testDb = () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error("TEST_DATABASE_URL is required (set it in the repo root .env)");
  }
  return createDb(url);
};

export const retriever = createRetriever(loadKnowledgeBase());

export function createTestApp(deps: Pick<AppDeps, "db"> & Partial<AppDeps>) {
  return createApp({
    provider: new MockProvider(),
    retriever,
    defaultPromptVersion: "v2",
    ...deps,
  });
}
