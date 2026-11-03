import { basename } from "node:path";
import type { RequestHandler } from "express";
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from "prom-client";
import { logger } from "./logger.js";

export const registry = new Registry();

const llmLabels = ["provider", "model", "prompt_version"] as const;

export const httpRequestDuration = new Histogram({
  name: "http_server_request_duration_seconds",
  help: "HTTP request latency by route and status",
  labelNames: ["method", "route", "status_code"] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

export const llmRequestDuration = new Histogram({
  name: "llm_request_duration_seconds",
  help: "Model call latency by provider, model, prompt version, and outcome",
  labelNames: [...llmLabels, "status"] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 32],
  registers: [registry],
});

export const llmRequests = new Counter({
  name: "llm_requests_total",
  help: "Model calls by outcome (succeeded, invalid_output, provider_error)",
  labelNames: [...llmLabels, "status"] as const,
  registers: [registry],
});

export const llmInvalidOutputs = new Counter({
  name: "llm_invalid_outputs_total",
  help: "Model calls whose output failed parsing or schema validation",
  labelNames: llmLabels,
  registers: [registry],
});

export const llmTokens = new Counter({
  name: "llm_tokens_total",
  help: "Tokens used by model calls",
  labelNames: [...llmLabels, "direction"] as const,
  registers: [registry],
});

export const llmCost = new Counter({
  name: "llm_cost_usd_total",
  help: "Estimated model spend in USD",
  labelNames: llmLabels,
  registers: [registry],
});

type EvalScoreSource = () => Promise<
  { dataset: string; promptVersion: string; scores: Record<string, number> }[]
>;
let evalScoreSource: EvalScoreSource | undefined;

/** `evals/datasets/holdout.jsonl` -> `holdout`. */
const datasetLabel = (path: string) => basename(path).replace(/\.jsonl$/, "");

/**
 * Evals run as a separate CLI process, so this gauge is read from the latest
 * stored run per dataset and prompt version each time /metrics is scraped.
 */
export const evalScore = new Gauge({
  name: "eval_score",
  help: "Pass rate (0-1) per scorer from the latest completed eval run per dataset and prompt version",
  labelNames: ["dataset", "prompt_version", "scorer"] as const,
  registers: [registry],
  async collect() {
    if (!evalScoreSource) return;
    let runs: Awaited<ReturnType<EvalScoreSource>>;
    try {
      runs = await evalScoreSource();
    } catch (err) {
      // Keep the last values rather than failing the whole scrape.
      logger.warn({ err }, "failed to load eval scores for /metrics");
      return;
    }
    this.reset();
    for (const run of runs) {
      for (const [scorer, value] of Object.entries(run.scores)) {
        this.set(
          { dataset: datasetLabel(run.dataset), prompt_version: run.promptVersion, scorer },
          value,
        );
      }
    }
  },
});

export function setEvalScoreSource(source: EvalScoreSource | undefined): void {
  evalScoreSource = source;
}

export interface LlmCallMetrics {
  provider: string;
  model: string;
  promptVersion: string;
  status: string;
  latencyMs: number;
  usage: { inputTokens: number; outputTokens: number };
  costUsd: number;
}

export function recordLlmCall(call: LlmCallMetrics): void {
  const labels = { provider: call.provider, model: call.model, prompt_version: call.promptVersion };
  llmRequestDuration.observe({ ...labels, status: call.status }, call.latencyMs / 1000);
  llmRequests.inc({ ...labels, status: call.status });
  if (call.status === "invalid_output") llmInvalidOutputs.inc(labels);
  llmTokens.inc({ ...labels, direction: "input" }, call.usage.inputTokens);
  llmTokens.inc({ ...labels, direction: "output" }, call.usage.outputTokens);
  llmCost.inc(labels, call.costUsd);
}

export function enableDefaultMetrics(): void {
  collectDefaultMetrics({ register: registry });
}

/**
 * Records request latency labeled by route pattern (e.g. /api/tickets/:id),
 * not raw URL, to keep label cardinality bounded.
 */
export const httpMetrics: RequestHandler = (req, res, next) => {
  const end = httpRequestDuration.startTimer();
  res.on("finish", () => {
    const route = req.route
      ? `${res.locals.routeBase ?? req.baseUrl}${req.route.path as string}`
      : "unmatched";
    end({ method: req.method, route, status_code: String(res.statusCode) });
  });
  next();
};

/**
 * Use at the top of a router: remembers the mount path, because Express resets
 * req.baseUrl when an error leaves the router before the response finishes.
 */
export const captureRouteBase: RequestHandler = (req, res, next) => {
  res.locals.routeBase = req.baseUrl;
  next();
};
