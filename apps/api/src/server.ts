import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { createEvalRepository } from "./evals/repository.js";
import { createProvider } from "./llm/index.js";
import { logger } from "./telemetry/logger.js";
import { enableDefaultMetrics, setEvalScoreSource } from "./telemetry/metrics.js";
import { shutdownTelemetry } from "./telemetry/otel.js";
import { createRetriever, loadKnowledgeBase } from "./triage/retrieval.js";

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
const retriever = createRetriever(loadKnowledgeBase(config.KB_DIR));
enableDefaultMetrics();
const evals = createEvalRepository(db);
setEvalScoreSource(() => evals.latestScores());
const app = createApp({
  db,
  provider: createProvider(config),
  retriever,
  defaultPromptVersion: config.DEFAULT_PROMPT_VERSION,
});

const server = app.listen(config.PORT, () => {
  logger.info(
    {
      port: config.PORT,
      provider: config.LLM_PROVIDER,
      promptVersion: config.DEFAULT_PROMPT_VERSION,
      kbSections: retriever.sections.length,
    },
    "API listening",
  );
});

function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  server.close(() => {
    void Promise.allSettled([db.destroy(), shutdownTelemetry()]).then(() => process.exit(0));
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
