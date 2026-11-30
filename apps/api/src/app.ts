import express, { type Express } from "express";
import { pinoHttp } from "pino-http";
import type { Db } from "./db/client.js";
import { errorHandler, notFoundHandler } from "./errors.js";
import type { PromptVersion } from "./llm/prompts/index.js";
import type { LlmProvider } from "./llm/provider.js";
import { createEvalRepository } from "./evals/repository.js";
import { evalsRouter } from "./routes/evals.js";
import { ticketsRouter } from "./routes/tickets.js";
import { promptsRouter, triageRouter } from "./routes/triage.js";
import { logger } from "./telemetry/logger.js";
import { httpMetrics, registry } from "./telemetry/metrics.js";
import { createTicketRepository } from "./tickets/repository.js";
import type { Retriever } from "./triage/retrieval.js";
import { createTriageService } from "./triage/service.js";

export interface AppDeps {
  db: Db;
  provider: LlmProvider;
  retriever: Retriever;
  defaultPromptVersion: PromptVersion;
}

const unloggedPaths = new Set(["/healthz", "/metrics"]);

export function createApp({ db, provider, retriever, defaultPromptVersion }: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => unloggedPaths.has(req.url?.split("?")[0] ?? "") },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
      serializers: {
        req: (req) => ({ method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(httpMetrics);
  app.use(express.json({ limit: "100kb" }));

  app.get("/healthz", async (_req, res) => {
    await db.raw("select 1");
    res.json({ status: "ok" });
  });

  app.get("/metrics", async (_req, res) => {
    res.type(registry.contentType).send(await registry.metrics());
  });

  const triageService = createTriageService({ db, provider, retriever, defaultPromptVersion });
  app.use("/api/tickets", ticketsRouter(createTicketRepository(db)));
  app.use("/api/tickets", triageRouter(triageService));
  app.use("/api/prompts", promptsRouter(defaultPromptVersion));
  app.use("/api/evals", evalsRouter(createEvalRepository(db)));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
