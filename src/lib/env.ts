import { z } from "zod";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(10),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(10),
  RETINAL_AI_PROVIDER: z.enum(["mock", "fda_authorized"]).default("mock"),
  MOCK_AI_LATENCY_MS: z.coerce.number().int().min(0).max(30000).default(1200),
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(15).max(600).default(60),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(240).default(30),
});

export function publicEnv() {
  return publicSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  });
}

/** Solo en el servidor. Nunca importar desde componentes cliente. */
export function serverEnv() {
  return serverSchema.parse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    RETINAL_AI_PROVIDER: process.env.RETINAL_AI_PROVIDER || undefined,
    MOCK_AI_LATENCY_MS: process.env.MOCK_AI_LATENCY_MS || undefined,
    SIGNED_URL_TTL_SECONDS: process.env.SIGNED_URL_TTL_SECONDS || undefined,
    SESSION_IDLE_MINUTES: process.env.SESSION_IDLE_MINUTES || undefined,
  });
}
