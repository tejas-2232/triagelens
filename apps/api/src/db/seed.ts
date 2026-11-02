import { loadConfig } from "../config.js";
import { createTicketRepository } from "../tickets/repository.js";
import type { CreateTicketInput } from "../tickets/schema.js";
import { createDb } from "./client.js";

const sampleTickets: CreateTicketInput[] = [
  {
    subject: "Charged twice for my March invoice",
    body: "I see two identical charges of $49 on my card for the March invoice. Please refund the duplicate.",
    customerEmail: "dana.ortiz@example.com",
  },
  {
    subject: "Dashboard returns 502 for everyone on our team",
    body: "Since about 9:40 UTC nobody on our team can load the dashboard. We just get a 502 Bad Gateway page.",
    customerEmail: "ops@northwind.example",
  },
  {
    subject: "Can't reset my password",
    body: "The password reset email never arrives. I've checked spam. My username is kwame_a.",
    customerEmail: "kwame.asante@example.com",
  },
  {
    subject: "CSV export drops rows with accented names",
    body: "When I export contacts to CSV, any row with an accented character in the name is missing from the file.",
    customerEmail: "lea.muller@example.com",
    status: "pending",
  },
  {
    subject: "Do you offer a nonprofit discount?",
    body: "We're a registered charity and wondered whether you have discounted pricing for nonprofits.",
    customerEmail: "hello@greenfields.example",
    status: "closed",
  },
];

const db = createDb(loadConfig().DATABASE_URL);

try {
  await db.migrate.latest();
  const existing = await db("tickets").count<{ count: string }[]>({ count: "*" });
  if (Number(existing[0]?.count ?? 0) > 0) {
    console.log("Tickets table already has data; skipping seed");
  } else {
    const repo = createTicketRepository(db);
    for (const ticket of sampleTickets) await repo.create(ticket);
    console.log(`Seeded ${sampleTickets.length} tickets`);
  }
} finally {
  await db.destroy();
}
