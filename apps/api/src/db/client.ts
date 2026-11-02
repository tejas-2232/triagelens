import knex, { type Knex } from "knex";
import { migrationSource } from "./migrations/index.js";

export type Db = Knex;

export function createDb(connectionString: string): Db {
  return knex({
    client: "pg",
    connection: connectionString,
    pool: { min: 0, max: 10 },
    migrations: { migrationSource },
  });
}
