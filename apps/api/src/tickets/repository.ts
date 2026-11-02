import type { Db } from "../db/client.js";
import {
  createTicketSchema,
  type CreateTicketInput,
  type ListTicketsQuery,
  type Ticket,
  type TicketStatus,
  type UpdateTicketInput,
} from "./schema.js";

interface TicketRow {
  id: string;
  subject: string;
  body: string;
  customer_email: string;
  status: TicketStatus;
  created_at: Date;
  updated_at: Date;
}

function toTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    subject: row.subject,
    body: row.body,
    customerEmail: row.customer_email,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toRow(input: UpdateTicketInput): Partial<TicketRow> {
  const row: Partial<TicketRow> = {};
  if (input.subject !== undefined) row.subject = input.subject;
  if (input.body !== undefined) row.body = input.body;
  if (input.customerEmail !== undefined) row.customer_email = input.customerEmail;
  if (input.status !== undefined) row.status = input.status;
  return row;
}

export function createTicketRepository(db: Db) {
  const tickets = () => db<TicketRow>("tickets");

  return {
    async list({ status, limit, offset }: ListTicketsQuery) {
      const base = tickets().modify((q) => {
        if (status) q.where({ status });
      });
      const [rows, countRows] = await Promise.all([
        base
          .clone()
          .select("*")
          .orderBy([
            { column: "created_at", order: "desc" },
            { column: "id", order: "desc" },
          ])
          .limit(limit)
          .offset(offset),
        base.clone().count<{ count: string }[]>({ count: "*" }),
      ]);
      return {
        items: rows.map(toTicket),
        total: Number(countRows[0]?.count ?? 0),
      };
    },

    async get(id: string): Promise<Ticket | undefined> {
      const row = await tickets().where({ id }).first();
      return row && toTicket(row);
    },

    async create(input: CreateTicketInput): Promise<Ticket> {
      const parsed = createTicketSchema.parse(input);
      const [row] = await tickets().insert(toRow(parsed)).returning("*");
      return toTicket(row as TicketRow);
    },

    async update(id: string, input: UpdateTicketInput): Promise<Ticket | undefined> {
      const [row] = await tickets()
        .where({ id })
        .update({ ...toRow(input), updated_at: db.fn.now() as unknown as Date })
        .returning("*");
      return row && toTicket(row as TicketRow);
    },

    async remove(id: string): Promise<boolean> {
      return (await tickets().where({ id }).delete()) > 0;
    },
  };
}

export type TicketRepository = ReturnType<typeof createTicketRepository>;
