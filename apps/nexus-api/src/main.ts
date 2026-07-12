import { loadEnv } from "@denarixx/config";
import { createDatabaseClient } from "@denarixx/database";
import { createOperationalMemory } from "@denarixx/operational-memory";
import { createIncidentIntelligence } from "@denarixx/incident-intelligence";
import { createRiskEngine } from "@denarixx/risk-engine";
import { createDecisionEngine } from "@denarixx/decision-engine";
import { createExplainabilityEngine } from "@denarixx/explainability-engine";
import { createTrustEngine } from "@denarixx/trust-engine";
import { createLogger } from "./lib/logger.js";
import { buildApp } from "./app.js";

async function main() {
  const env = loadEnv();
  const logger = createLogger(env);

  const { db, queryClient } = createDatabaseClient(env.DATABASE_URL);
  const memory = createOperationalMemory(db);
  const incidentIntelligence = createIncidentIntelligence(db);
  const riskEngine = createRiskEngine(db);
  const decisionEngine = createDecisionEngine(db);
  const explainabilityEngine = createExplainabilityEngine(db);
  const trustEngine = createTrustEngine(db);
  const checkDatabase = async () => {
    await queryClient`select 1`;
    return true;
  };

  const app = await buildApp(env, logger, {
    memory,
    incidentIntelligence,
    riskEngine,
    decisionEngine,
    explainabilityEngine,
    trustEngine,
    checkDatabase
  });

  try {
    await app.listen({ port: env.NEXUS_API_PORT, host: env.NEXUS_API_HOST });
    logger.info(
      { port: env.NEXUS_API_PORT, host: env.NEXUS_API_HOST },
      "nexus-api listening"
    );
  } catch (err) {
    logger.error({ err }, "failed to start nexus-api");
    process.exit(1);
  }

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "shutting down nexus-api");
    await app.close();
    await queryClient.end();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("fatal error during nexus-api startup", err);
  process.exit(1);
});
