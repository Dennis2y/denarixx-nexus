import type pino from "pino";
import type { NexusDb } from "@denarixx/database";
import type { RiskEngine } from "@denarixx/risk-engine";
import type { TenantContext } from "@denarixx/shared-types";
import { findPendingRiskEvents } from "./pendingEvents.js";
import { resolveTenantContext } from "./tenantContext.js";

export interface RiskEvaluationCycleResult {
  /** Events actually passed through evaluateRiskForEvent (matched zero or more rules - both count as evaluated). */
  evaluatedCount: number;
  /** Events left un-evaluated this cycle because their tenant currently has no active API key. Retried on the next cycle - riskEvaluatedAt is intentionally left null for these. */
  skippedCount: number;
  /** Events whose evaluation threw. Logged and left null too, so they are retried rather than silently lost. */
  failedCount: number;
}

/**
 * One pass over the risk-evaluation queue (events.riskEvaluatedAt IS NULL,
 * across every tenant). This is the automatic side of Risk Intelligence:
 * nexus-api's POST /api/v1/risk/evaluate exists for on-demand/manual
 * evaluation, but every event ingested through the normal Event Gateway
 * path gets picked up here without any caller having to ask for it.
 *
 * Failures are isolated per-event on purpose - one malformed event or one
 * transient DB error must not stop the rest of the batch (or the worker
 * process) from making progress.
 */
export async function runRiskEvaluationCycle(
  db: NexusDb,
  riskEngine: RiskEngine,
  logger: pino.Logger,
  batchSize: number
): Promise<RiskEvaluationCycleResult> {
  const pending = await findPendingRiskEvents(db, batchSize);
  const result: RiskEvaluationCycleResult = { evaluatedCount: 0, skippedCount: 0, failedCount: 0 };

  if (pending.length === 0) return result;

  const tenantContextCache = new Map<string, TenantContext | null>();

  for (const event of pending) {
    const tenant = await resolveTenantContext(db, event.tenantId, tenantContextCache);
    if (!tenant) {
      result.skippedCount += 1;
      logger.warn(
        { tenantId: event.tenantId, eventId: event.eventId },
        "skipping risk evaluation - tenant has no active API key to resolve a TenantContext from"
      );
      continue;
    }

    try {
      const assessments = await riskEngine.evaluateRiskForEvent(tenant, event.eventId);
      result.evaluatedCount += 1;
      logger.debug(
        { tenantId: event.tenantId, eventId: event.eventId, matchedRuleCount: assessments.length },
        "risk evaluation complete"
      );
    } catch (err) {
      result.failedCount += 1;
      logger.error(
        { err, tenantId: event.tenantId, eventId: event.eventId },
        "risk evaluation failed for event - will retry next cycle (riskEvaluatedAt left null)"
      );
    }
  }

  if (result.evaluatedCount > 0 || result.skippedCount > 0 || result.failedCount > 0) {
    logger.info(
      { batchSize: pending.length, ...result },
      "risk evaluation cycle finished"
    );
  }

  return result;
}
