import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

// Same as --env-file-if-exists=../../.env: optional, and real env vars win.
const envPath = new URL("../../.env", import.meta.url);
const rootEnv = existsSync(envPath) ? parseEnv(readFileSync(envPath, "utf8")) : {};
const fileOnly = Object.fromEntries(Object.entries(rootEnv).filter(([key]) => !(key in process.env)));

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Integration tests share one Postgres database.
    fileParallelism: false,
    env: { ...fileOnly, LOG_LEVEL: "silent" },
  },
});
