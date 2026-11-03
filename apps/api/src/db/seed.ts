import { readFileSync } from "node:fs";
import { loadConfig } from "../config.js";
import { createTicketRepository } from "../tickets/repository.js";
import type { CreateTicketInput } from "../tickets/schema.js";
import { createDb, type Db } from "./client.js";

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

// Same depth from src/db and dist/db; only run from a repo checkout.
const holdoutPath = new URL("../../../../evals/datasets/holdout.jsonl", import.meta.url);

/** The held-out eval cases as tickets, so the UI can triage unseen, labeled tickets. */
function holdoutTickets(): CreateTicketInput[] {
  return readFileSync(holdoutPath, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const c = JSON.parse(line) as { id: string; subject: string; body: string };
      return { subject: c.subject, body: c.body, customerEmail: `${c.id}@customers.example` };
    });
}

async function seedSamples(db: Db) {
  const existing = await db("tickets").count<{ count: string }[]>({ count: "*" });
  if (Number(existing[0]?.count ?? 0) > 0) {
    console.log("Tickets table already has data; skipping sample tickets");
    return;
  }
  const repo = createTicketRepository(db);
  for (const ticket of sampleTickets) await repo.create(ticket);
  console.log(`Seeded ${sampleTickets.length} sample tickets`);
}

/** Adds holdout tickets that aren't already present; safe to re-run. */
async function seedHoldout(db: Db) {
  const repo = createTicketRepository(db);
  let added = 0;
  const tickets = holdoutTickets();
  for (const ticket of tickets) {
    const exists = await db("tickets")
      .where({ subject: ticket.subject, body: ticket.body })
      .first("id");
    if (exists) continue;
    await repo.create(ticket);
    added++;
  }
  console.log(`Seeded ${added} holdout tickets (${tickets.length - added} already present)`);
}

const db = createDb(loadConfig().DATABASE_URL);

try {
  await db.migrate.latest();
  await (process.argv.includes("--holdout") ? seedHoldout(db) : seedSamples(db));
} finally {
  await db.destroy();
}
