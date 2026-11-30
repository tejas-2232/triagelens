import { z } from "zod";
import { NotFoundError } from "../errors.js";
import { ticketIdSchema } from "../tickets/schema.js";

export function parseTicketId(raw: string): string {
  const result = ticketIdSchema.safeParse(raw);
  if (!result.success) throw new NotFoundError("Ticket not found");
  return result.data;
}

/** Malformed ids can't match a row, so they're a 404 rather than a 400. */
export function parseUuid(raw: string, notFoundMessage: string): string {
  const result = z.uuid().safeParse(raw);
  if (!result.success) throw new NotFoundError(notFoundMessage);
  return result.data;
}
