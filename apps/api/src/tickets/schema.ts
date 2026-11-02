import { z } from "zod";

export const ticketStatuses = ["open", "pending", "closed"] as const;
export const ticketStatusSchema = z.enum(ticketStatuses);
export type TicketStatus = z.infer<typeof ticketStatusSchema>;

const ticketFields = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
  customerEmail: z.email().max(320),
  status: ticketStatusSchema,
});

export const createTicketSchema = ticketFields.extend({
  status: ticketStatusSchema.default("open"),
});
export type CreateTicketInput = z.input<typeof createTicketSchema>;

// Built from ticketFields, not createTicketSchema, so a partial update never
// picks up the status default.
export const updateTicketSchema = ticketFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>;

export const listTicketsQuerySchema = z.object({
  status: ticketStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListTicketsQuery = z.infer<typeof listTicketsQuerySchema>;

export const ticketIdSchema = z.uuid();

export interface Ticket {
  id: string;
  subject: string;
  body: string;
  customerEmail: string;
  status: TicketStatus;
  createdAt: Date;
  updatedAt: Date;
}
