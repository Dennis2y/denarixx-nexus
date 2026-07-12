import { z } from "zod";

/**
 * Environment contract shared by every NEXUS application.
 *
 * This is deliberately centralized so that:
 *  - every app fails fast, at boot, with a readable error when config is
 *    missing or malformed, instead of failing later inside a request handler
 *  - no application hand-rolls its own env parsing (rule: no duplicated logic)
 *  - swapping the auth mechanism, DB driver, etc. later only touches this file
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),

  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required (see .env.example)")
    .refine((v) => v.startsWith("postgresql://") || v.startsWith("postgres://"), {
      message: "DATABASE_URL must be a postgres connection string"
    }),

  NEXUS_API_PORT: z.coerce.number().int().positive().default(4000),
  NEXUS_API_HOST: z.string().default("0.0.0.0"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),

  NEXUS_DEV_SEED_API_KEY: z.string().min(8).optional(),
  NEXUS_WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
  NEXUS_WORKER_RISK_BATCH_SIZE: z.coerce.number().int().positive().max(500).default(50),
  /** Phase 5: how many pending risk assessments (decisionEvaluatedAt IS NULL) the decision-evaluation cycle picks up per tick - same rationale/shape as NEXUS_WORKER_RISK_BATCH_SIZE. */
  NEXUS_WORKER_DECISION_BATCH_SIZE: z.coerce.number().int().positive().max(500).default(50),
  /** Phase 6: how many pending risk/decision assessments (explainedAt IS NULL) the explanation-generation cycle picks up per tick, per queue - same rationale/shape as NEXUS_WORKER_DECISION_BATCH_SIZE. */
  NEXUS_WORKER_EXPLAIN_BATCH_SIZE: z.coerce.number().int().positive().max(500).default(50),
  /** Phase 7: how many pending, already-explained risk/decision assessments (explainedAt IS NOT NULL AND trustedAt IS NULL) the trust-assessment-generation cycle picks up per tick, per queue - same rationale/shape as NEXUS_WORKER_EXPLAIN_BATCH_SIZE. */
  NEXUS_WORKER_TRUST_BATCH_SIZE: z.coerce.number().int().positive().max(500).default(50)
});

export type NexusEnv = z.infer<typeof envSchema>;

let cachedEnv: NexusEnv | undefined;

export class EnvironmentValidationError extends Error {
  constructor(public readonly issues: z.ZodIssue[]) {
    super(
      `Invalid environment configuration:\n${issues
        .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join("\n")}`
    );
    this.name = "EnvironmentValidationError";
  }
}

/**
 * Parses and validates `process.env` once per process. Throws
 * EnvironmentValidationError with a readable, per-field breakdown when the
 * environment is misconfigured, instead of letting an app boot into a
 * half-broken state.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): NexusEnv {
  if (cachedEnv) return cachedEnv;

  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvironmentValidationError(result.error.issues);
  }

  cachedEnv = result.data;
  return cachedEnv;
}

/** Test-only helper to reset the memoized env between test cases. */
export function __resetEnvCacheForTests(): void {
  cachedEnv = undefined;
}
