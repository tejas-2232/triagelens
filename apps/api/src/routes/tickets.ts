import { Router } from "express";
import type { TicketRepository } from "../tickets/repository.js";
import {
  createTicketSchema,
  listTicketsQuerySchema,
  updateTicketSchema,
} from "../tickets/schema.js";
import { NotFoundError } from "../errors.js";
import { captureRouteBase } from "../telemetry/metrics.js";
import { parseTicketId as parseId } from "./params.js";

export function ticketsRouter(repo: TicketRepository): Router {
  const router = Router();
  router.use(captureRouteBase);

  router.get("/", async (req, res) => {
    const query = listTicketsQuerySchema.parse(req.query);
    res.json(await repo.list(query));
  });

  router.post("/", async (req, res) => {
    const input = createTicketSchema.parse(req.body);
    const ticket = await repo.create(input);
    res.status(201).location(`/api/tickets/${ticket.id}`).json(ticket);
  });

  router.get("/:id", async (req, res) => {
    const ticket = await repo.get(parseId(req.params.id));
    if (!ticket) throw new NotFoundError("Ticket not found");
    res.json(ticket);
  });

  router.patch("/:id", async (req, res) => {
    const id = parseId(req.params.id);
    const input = updateTicketSchema.parse(req.body);
    const ticket = await repo.update(id, input);
    if (!ticket) throw new NotFoundError("Ticket not found");
    res.json(ticket);
  });

  router.delete("/:id", async (req, res) => {
    const deleted = await repo.remove(parseId(req.params.id));
    if (!deleted) throw new NotFoundError("Ticket not found");
    res.status(204).end();
  });

  return router;
}
