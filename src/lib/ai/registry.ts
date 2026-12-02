import "server-only";
import { serverEnv } from "@/lib/env";
import { AuthorizedRetinalAIProviderAdapter } from "./authorized-provider-adapter";
import { MockRetinalAIProvider } from "./mock-provider";
import type { RetinalAIProvider } from "./types";

// Una sola instancia por proceso para conservar la idempotencia del simulador.
const globalForAi = globalThis as unknown as { __mockRetinalAi?: MockRetinalAIProvider };

export function getRetinalAIProvider(providerKey?: string | null): RetinalAIProvider {
  const env = serverEnv();
  const key = providerKey ?? env.RETINAL_AI_PROVIDER;
  if (key === "fda_authorized") {
    return new AuthorizedRetinalAIProviderAdapter({
      baseUrl: process.env.RETINAL_AI_BASE_URL,
      secretEnvVar: "RETINAL_AI_API_KEY",
    });
  }
  if (!globalForAi.__mockRetinalAi) {
    globalForAi.__mockRetinalAi = new MockRetinalAIProvider({ latencyMs: env.MOCK_AI_LATENCY_MS });
  }
  return globalForAi.__mockRetinalAi;
}
