import type { Config } from "../config.js";
import { MockProvider } from "./mockProvider.js";
import type { LlmProvider } from "./provider.js";

export function createProvider(config: Config): LlmProvider {
  switch (config.LLM_PROVIDER) {
    case "mock":
      return new MockProvider({
        latencyMs: config.MOCK_LATENCY_MS,
        latencyJitterMs: config.MOCK_LATENCY_JITTER_MS,
        errorRate: config.MOCK_ERROR_RATE,
        invalidOutputRate: config.MOCK_INVALID_RATE,
      });
  }
}
