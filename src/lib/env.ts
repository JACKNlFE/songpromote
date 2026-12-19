import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_AUDIO_MODEL: z.string().default("gpt-6.3-astra"),
  OPENAI_REASONING_MODEL: z.string().default("gpt-6.3-astra"),
  OPENAI_EXTRACTION_MODEL: z.string().default("gpt-6.1-terra"),
  SERPAPI_API_KEY: z.string().optional(),
  APIFY_TOKEN: z.string().optional(),
  ENABLE_APIFY: z.string().optional(),
  APIFY_ALLOWED_ACTOR_IDS: z.string().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  AUTH_SECRET: z.string().optional(),
  APP_BASE_URL: z.string().default("http://localhost:3000"),
  DEFAULT_MAX_JOB_USD: z.string().default("3.00"),
  DEFAULT_MAX_SEARCH_QUERIES: z.string().default("25"),
  DEFAULT_MAX_CANDIDATES: z.string().default("80"),
  DEFAULT_MAX_PAGE_FETCHES: z.string().default("100"),
  DEFAULT_MAX_JOB_MINUTES: z.string().default("12"),
  MAX_UPLOAD_MB: z.string().default("20"),
  AUDIO_RETENTION_HOURS: z.string().default("24"),
  SERPAPI_USD_PER_SEARCH: z.string().default("0.025"),
  WORKER_INLINE: z.string().optional(),
  WORKER_ID: z.string().optional(),
  GLOBAL_DAILY_USD_CAP: z.string().default("25"),
});

export type AppEnv = z.infer<typeof envSchema>;

export function env(): AppEnv {
  return envSchema.parse(process.env);
}

export function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function requireAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be set in production");
  }
  return "dev-only-auth-secret-change-me";
}

export function providerStatus() {
  const e = env();
  return {
    database: Boolean(e.DATABASE_URL),
    openai: Boolean(e.OPENAI_API_KEY),
    serpapi: Boolean(e.SERPAPI_API_KEY),
    r2: Boolean(e.R2_ACCOUNT_ID && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET),
    apify: e.ENABLE_APIFY === "true" && Boolean(e.APIFY_TOKEN),
    auth: Boolean(e.AUTH_SECRET) || process.env.NODE_ENV !== "production",
    audioModel: e.OPENAI_AUDIO_MODEL,
    reasoningModel: e.OPENAI_REASONING_MODEL,
    extractionModel: e.OPENAI_EXTRACTION_MODEL,
  };
}
