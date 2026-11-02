import { loadConfig } from "../config.js";
import { createDb } from "./client.js";

const db = createDb(loadConfig().DATABASE_URL);

try {
  const [batch, applied] = (await db.migrate.latest()) as [number, string[]];
  console.log(
    applied.length
      ? `Applied batch ${batch}: ${applied.join(", ")}`
      : "Database is up to date",
  );
} finally {
  await db.destroy();
}
