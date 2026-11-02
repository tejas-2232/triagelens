import { z } from "zod";
import { promptVersions } from "./llm/prompts/index.js";

const rate = z.coerce.number().min(0).max(1);

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  KB_DIR: z.string().optional(),
  LLM_PROVIDER: z.enum(["mock"]).default("mock"),
  DEFAULT_PROMPT_VERSION: z.enum(promptVersions).default("v2"),
  MOCK_LATENCY_MS: z.coerce.number().int().min(0).default(250),
  MOCK_LATENCY_JITTER_MS: z.coerce.number().int().min(0).default(250),
  MOCK_ERROR_RATE: rate.default(0),
  MOCK_INVALID_RATE: rate.default(0),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return envSchema.parse(env);
}
