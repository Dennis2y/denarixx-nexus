import pino from "pino";
import { loadEnv } from "@denarixx/config";
import { createDatabaseClient } from "@denarixx/database";
import { createRiskEngine } from "@denarixx/risk-engine";
import { createDecisionEngine } from "@denarixx/decision-engine";
import { createExplainabilityEngine } from "@denarixx/explainability-engine";
import { createTrustEngine } from "@denarixx/trust-engine";
import { runRiskEvaluationCycle } from "./riskPolling/cycle.js";
import { runDecisionEvaluationCycle } from "./decisionPolling/cycle.js";
import { runExplanationGenerationCycle } from "./explainPolling/cycle.js";
import { runTrustAssessmentGenerationCycle } from "./trustPolling/cycle.js";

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
 *
 * Phase 5 scope: automatic Decision Intelligence generation, the same
 * shape as the Phase 4 risk-evaluation loop above but polling
 * `risk_assessments.decisionEvaluatedAt IS NULL` instead - see
 * decisionPolling/cycle.ts for the one documented staleness caveat (a
 * risk assessment's *first* evaluation is always picked up; a
 * subsequent re-evaluation of an already-decided risk assessment is
 * not automatically re-queued in Phase 5).
 *
 * Phase 6 scope: automatic Explainability Engine generation, polling
 * both `risk_assessments.explainedAt IS NULL` and
 * `decision_assessments.explainedAt IS NULL` on the same fixed interval
 * - see explainPolling/cycle.ts for the full rationale and the one
 * carried-over staleness caveat.
 *
 * Phase 7 scope: automatic Trust & Confidence Engine generation, polling
 * both `risk_assessments.explainedAt IS NOT NULL AND trustedAt IS NULL`
 * and the same shape for `decision_assessments` - see
 * trustPolling/cycle.ts for the full rationale and the one carried-over
 * staleness caveat.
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
  const decisionEngine = createDecisionEngine(db);
  const explainabilityEngine = createExplainabilityEngine(db);
  const trustEngine = createTrustEngine(db);

  logger.info(
    {
      intervalMs: env.NEXUS_WORKER_POLL_INTERVAL_MS,
      riskBatchSize: env.NEXUS_WORKER_RISK_BATCH_SIZE,
      decisionBatchSize: env.NEXUS_WORKER_DECISION_BATCH_SIZE,
      explainBatchSize: env.NEXUS_WORKER_EXPLAIN_BATCH_SIZE,
      trustBatchSize: env.NEXUS_WORKER_TRUST_BATCH_SIZE
    },
    "nexus-worker started"
  );

  // Four independent in-flight guards - a slow decision cycle (which reads
  // risk assessments risk-evaluation itself just produced) must not be
  // blocked waiting on a slow risk cycle, an explanation cycle (which
  // reads both risk and decision assessments) must not be blocked on
  // either, and a trust cycle (which reads already-explained assessments)
  // must not be blocked on any of the three; they poll different queues
  // and share nothing but the same timer tick.
  let riskCycleInFlight = false;
  let decisionCycleInFlight = false;
  let explainCycleInFlight = false;
  let trustCycleInFlight = false;

  const tick = () => {
    // Guards against a slow cycle overlapping with the next timer fire -
    // the poll interval is a "how often to check", not a promise that the
    // previous cycle has finished by then.
    if (riskCycleInFlight) {
      logger.debug("skipping tick - previous risk evaluation cycle still in flight");
    } else {
      riskCycleInFlight = true;
      runRiskEvaluationCycle(db, riskEngine, logger, env.NEXUS_WORKER_RISK_BATCH_SIZE)
        .catch((err) => {
          logger.error({ err }, "risk evaluation cycle failed unexpectedly");
        })
        .finally(() => {
          riskCycleInFlight = false;
        });
    }

    if (decisionCycleInFlight) {
      logger.debug("skipping tick - previous decision evaluation cycle still in flight");
    } else {
      decisionCycleInFlight = true;
      runDecisionEvaluationCycle(db, decisionEngine, logger, env.NEXUS_WORKER_DECISION_BATCH_SIZE)
        .catch((err) => {
          logger.error({ err }, "decision evaluation cycle failed unexpectedly");
        })
        .finally(() => {
          decisionCycleInFlight = false;
        });
    }

    if (explainCycleInFlight) {
      logger.debug("skipping tick - previous explanation generation cycle still in flight");
    } else {
      explainCycleInFlight = true;
      runExplanationGenerationCycle(db, explainabilityEngine, logger, env.NEXUS_WORKER_EXPLAIN_BATCH_SIZE)
        .catch((err) => {
          logger.error({ err }, "explanation generation cycle failed unexpectedly");
        })
        .finally(() => {
          explainCycleInFlight = false;
        });
    }

    if (trustCycleInFlight) {
      logger.debug("skipping tick - previous trust assessment generation cycle still in flight");
    } else {
      trustCycleInFlight = true;
      runTrustAssessmentGenerationCycle(db, trustEngine, logger, env.NEXUS_WORKER_TRUST_BATCH_SIZE)
        .catch((err) => {
          logger.error({ err }, "trust assessment generation cycle failed unexpectedly");
        })
        .finally(() => {
          trustCycleInFlight = false;
        });
    }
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
