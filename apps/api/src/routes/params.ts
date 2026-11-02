import { NotFoundError } from "../errors.js";
import { ticketIdSchema } from "../tickets/schema.js";

export function parseTicketId(raw: string): string {
  const result = ticketIdSchema.safeParse(raw);
  if (!result.success) throw new NotFoundError("Ticket not found");
  return result.data;
}
