import pino from "pino";
import { loadEnv } from "@denarixx/config";
import { createDatabaseClient } from "@denarixx/database";
import { createRiskEngine } from "@denarixx/risk-engine";
import { runRiskEvaluationCycle } from "./riskPolling/cycle.js";

/**
 * nexus-worker is the home for background/async processing that should not
 * block the request/response cycle in nexus-api.
 *
 * Phase 4 scope: automatic Risk Intelligence evaluation. Every event
 * ingested through the Event Gateway (or replayed historically) eventually
 * gets `riskEvaluatedAt` set by @denarixx/risk-engine's
 * evaluateRiskForEvent - this loop is what drives that for the normal
 * "just ingested" path, polling `events.riskEvaluatedAt IS NULL` on a
 * fixed interval across every tenant. On-demand evaluation
 * (POST /api/v1/risk/evaluate[/batch]) and historical replay
 * (scripts/replay-risk.ts) both call the exact same risk-engine functions,
 * so behaviour is identical regardless of which path triggered it.
 *
 * Incident re-correlation sweeps / anomaly checks remain future worker
 * scope - not part of Phase 4.
 */
async function main() {
  const env = loadEnv();
  const logger = pino({
    level: env.LOG_LEVEL,
    transport:
      env.NODE_ENV === "development"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
    base: { service: "nexus-worker" }
  });

  const { db, queryClient } = createDatabaseClient(env.DATABASE_URL);
  const riskEngine = createRiskEngine(db);

  logger.info(
    { intervalMs: env.NEXUS_WORKER_POLL_INTERVAL_MS, batchSize: env.NEXUS_WORKER_RISK_BATCH_SIZE },
    "nexus-worker started"
  );

  let cycleInFlight = false;

  const tick = () => {
    // Guards against a slow cycle overlapping with the next timer fire -
    // the poll interval is a "how often to check", not a promise that the
    // previous cycle has finished by then.
    if (cycleInFlight) {
      logger.debug("skipping tick - previous risk evaluation cycle still in flight");
      return;
    }

    cycleInFlight = true;
    runRiskEvaluationCycle(db, riskEngine, logger, env.NEXUS_WORKER_RISK_BATCH_SIZE)
      .catch((err) => {
        logger.error({ err }, "risk evaluation cycle failed unexpectedly");
      })
      .finally(() => {
        cycleInFlight = false;
      });
  };

  const interval = setInterval(tick, env.NEXUS_WORKER_POLL_INTERVAL_MS);
  tick(); // don't wait a full interval for the first pass

  const shutdown = (signal: string) => {
    logger.info({ signal }, "shutting down nexus-worker");
    clearInterval(interval);
    void queryClient.end().finally(() => process.exit(0));
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("fatal error during nexus-worker startup", err);
  process.exit(1);
});
