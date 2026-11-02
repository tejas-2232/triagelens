import { Router } from "express";
import { z } from "zod";
import { NotFoundError } from "../errors.js";
import { listPrompts, promptVersions } from "../llm/prompts/index.js";
import { captureRouteBase } from "../telemetry/metrics.js";
import type { TriageService } from "../triage/service.js";
import { parseTicketId } from "./params.js";

const triageRequestSchema = z.object({
  promptVersion: z.enum(promptVersions).optional(),
});

/** Mounted at /api/tickets alongside the tickets router. */
export function triageRouter(service: TriageService): Router {
  const router = Router();
  router.use(captureRouteBase);

  router.post("/:id/triage", async (req, res) => {
    const id = parseTicketId(req.params.id);
    const { promptVersion } = triageRequestSchema.parse(req.body ?? {});
    const record = await service.run(id, promptVersion);
    if (!record) throw new NotFoundError("Ticket not found");
    // Model failures are recorded, not thrown; 502 marks the upstream failure
    // while still returning the stored record.
    res.status(record.status === "succeeded" ? 201 : 502).json(record);
  });

  router.get("/:id/triages", async (req, res) => {
    const id = parseTicketId(req.params.id);
    res.json({ items: await service.listForTicket(id) });
  });

  return router;
}

export function promptsRouter(defaultVersion: string): Router {
  const router = Router();
  router.use(captureRouteBase);
  router.get("/", (_req, res) => {
    res.json({
      defaultVersion,
      items: listPrompts().map(({ version, description }) => ({ version, description })),
    });
  });
  return router;
}
