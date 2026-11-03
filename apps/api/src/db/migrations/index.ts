import type { Knex } from "knex";
import * as createTickets from "./001_create_tickets.js";
import * as createTriages from "./002_create_triages.js";
import * as createLlmCalls from "./003_create_llm_calls.js";
import * as createEvals from "./004_create_evals.js";

// Migrations are registered in code rather than discovered from disk so they
// load the same way under tsx, vitest, and compiled output.
const migrations: Record<string, Knex.Migration> = {
  "001_create_tickets": createTickets,
  "002_create_triages": createTriages,
  "003_create_llm_calls": createLlmCalls,
  "004_create_evals": createEvals,
};

export const migrationSource: Knex.MigrationSource<string> = {
  getMigrations: async () => Object.keys(migrations),
  getMigrationName: (name) => name,
  getMigration: async (name) => {
    const migration = migrations[name];
    if (!migration) throw new Error(`Unknown migration: ${name}`);
    return migration;
  },
};
