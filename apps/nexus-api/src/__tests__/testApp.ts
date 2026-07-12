import pino from "pino";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { createOperationalMemory, generateApiKey } from "@denarixx/operational-memory";
import { createIncidentIntelligence } from "@denarixx/incident-intelligence";
import { createRiskEngine } from "@denarixx/risk-engine";
import { DEFAULT_RISK_RULES } from "@denarixx/risk-rules";
import { createDecisionEngine } from "@denarixx/decision-engine";
import { createExplainabilityEngine } from "@denarixx/explainability-engine";
import { createTrustEngine } from "@denarixx/trust-engine";
import { DEFAULT_DECISION_POLICIES } from "@denarixx/decision-policies";
import { __resetEnvCacheForTests, loadEnv } from "@denarixx/config";
import { buildApp } from "../app.js";

const baseTestEnv = {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://nexus:pw@localhost:5432/nexus", // unused by the test DB itself, only satisfies env validation
  NEXUS_API_PORT: "4000",
  NEXUS_API_HOST: "0.0.0.0",
  CORS_ORIGIN: "http://localhost:5173",
  NEXUS_WORKER_POLL_INTERVAL_MS: "2000"
};

export interface CreateTestAppOptions {
  /** Overridden in stream/heartbeat tests so they don't wait 15 real seconds. */
  streamHeartbeatIntervalMs?: number;
}

/**
 * Full HTTP-level test harness: a real Fastify app (via buildApp) wired to
 * a PGlite-backed operational memory instance, with one tenant + API key
 * pre-seeded so tests can authenticate immediately.
 */
export async function createTestApp(options: CreateTestAppOptions = {}) {
  const { db, close: closeDb } = await createTestDatabase();
  const memory = createOperationalMemory(db);
  const incidentIntelligence = createIncidentIntelligence(db);
  const riskEngine = createRiskEngine(db);
  const decisionEngine = createDecisionEngine(db);
  const explainabilityEngine = createExplainabilityEngine(db);
  const trustEngine = createTrustEngine(db);

  const [tenant] = await db.insert(schema.tenants).values({ name: "Test Tenant", slug: `test-${Date.now()}` }).returning();
  const { plaintext, hash, prefix } = generateApiKey();
  const [apiKey] = await db
    .insert(schema.apiKeys)
    .values({ tenantId: tenant!.id, keyHash: hash, keyPrefix: prefix, name: "test key" })
    .returning();

  const [otherTenant] = await db.insert(schema.tenants).values({ name: "Other Tenant", slug: `other-${Date.now()}` }).returning();
  const otherKey = generateApiKey();
  await db.insert(schema.apiKeys).values({ tenantId: otherTenant!.id, keyHash: otherKey.hash, keyPrefix: otherKey.prefix, name: "other key" });

  // Every HTTP-level test gets the illustrative default rules pre-seeded for
  // the primary tenant, so risk route tests exercise real rule matching
  // rather than an empty rule set. The "other" tenant is intentionally left
  // unseeded - tenant-isolation tests should not assume it has rules.
  await riskEngine.seedDefaultRules({ tenantId: tenant!.id, apiKeyId: apiKey!.id }, DEFAULT_RISK_RULES);
  // Same rationale as the default risk rules above - decision route tests
  // should exercise real policy evaluation, not an empty policy set. The
  // "other" tenant is intentionally left unseeded (tenant-isolation tests
  // should not assume it has policies either).
  await decisionEngine.seedDefaultPolicies({ tenantId: tenant!.id, apiKeyId: apiKey!.id }, DEFAULT_DECISION_POLICIES);

  __resetEnvCacheForTests();
  const env = loadEnv(baseTestEnv);
  const app = await buildApp(env, pino({ level: "silent" }), {
    memory,
    incidentIntelligence,
    riskEngine,
    decisionEngine,
    explainabilityEngine,
    trustEngine,
    checkDatabase: async () => true,
    streamHeartbeatIntervalMs: options.streamHeartbeatIntervalMs
  });

  return {
    app,
    db,
    tenantId: tenant!.id,
    apiKeyId: apiKey!.id,
    apiKeyPlaintext: plaintext,
    otherTenantApiKeyPlaintext: otherKey.plaintext,
    close: async () => {
      await app.close();
      await closeDb();
    }
  };
}

export function authHeader(apiKeyPlaintext: string) {
  return { authorization: `Bearer ${apiKeyPlaintext}` };
}

/**
 * Binds the app to a real ephemeral TCP port. Needed for SSE and WebSocket
 * tests specifically - `.inject()` cannot exercise a hijacked streaming
 * response or a real socket upgrade, both of which require an actual
 * listening server.
 */
export async function listen(app: Awaited<ReturnType<typeof createTestApp>>["app"]): Promise<string> {
  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  return address;
}
