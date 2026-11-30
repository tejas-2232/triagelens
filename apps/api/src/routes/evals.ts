import { Router } from "express";
import { z } from "zod";
import { NotFoundError } from "../errors.js";
import { compareRuns } from "../evals/compare.js";
import type { EvalRepository } from "../evals/repository.js";
import { captureRouteBase } from "../telemetry/metrics.js";
import { parseUuid } from "./params.js";

const listRunsQuerySchema = z.object({
  dataset: z
    .string()
    .regex(/^[\w-]+$/, "Expected a dataset name like triage or holdout")
    .optional(),
  promptVersion: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const compareQuerySchema = z.object({ base: z.string(), head: z.string() });

export function evalsRouter(repo: EvalRepository): Router {
  const router = Router();
  router.use(captureRouteBase);

  router.get("/runs", async (req, res) => {
    const { dataset, ...query } = listRunsQuerySchema.parse(req.query);
    res.json({ items: await repo.listRuns({ ...query, datasetName: dataset }) });
  });

  router.get("/runs/:id", async (req, res) => {
    const id = parseUuid(req.params.id, "Eval run not found");
    const run = await repo.getRun(id);
    if (!run) throw new NotFoundError("Eval run not found");
    res.json({ run, results: await repo.listResults(id) });
  });

  router.get("/compare", async (req, res) => {
    const query = compareQuerySchema.parse(req.query);
    const baseId = parseUuid(query.base, "Base eval run not found");
    const headId = parseUuid(query.head, "Head eval run not found");
    const [base, head] = await Promise.all([repo.getRun(baseId), repo.getRun(headId)]);
    if (!base) throw new NotFoundError("Base eval run not found");
    if (!head) throw new NotFoundError("Head eval run not found");
    const [baseResults, headResults] = await Promise.all([
      repo.listResults(baseId),
      repo.listResults(headId),
    ]);
    res.json(compareRuns(base, baseResults, head, headResults));
  });

  return router;
}
