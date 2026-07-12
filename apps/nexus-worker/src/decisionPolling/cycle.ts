import type pino from "pino";
import type { NexusDb } from "@denarixx/database";
import type { DecisionEngine } from "@denarixx/decision-engine";
import type { TenantContext } from "@denarixx/shared-types";
import { findPendingDecisionRiskAssessments } from "./pendingRiskAssessments.js";
import { resolveTenantContext } from "../riskPolling/tenantContext.js";

export interface DecisionEvaluationCycleResult {
  /** Risk assessments actually passed through evaluateDecisionForRiskAssessment. */
  evaluatedCount: number;
  /** Risk assessments left un-evaluated this cycle because their tenant currently has no active API key. Retried next cycle. */
  skippedCount: number;
  /** Risk assessments whose evaluation threw. Logged and left null too, so they are retried rather than silently lost. */
  failedCount: number;
}

/**
 * One pass over the decision-evaluation queue
 * (risk_assessments.decisionEvaluatedAt IS NULL, across every tenant) -
 * the automatic side of the Decision Intelligence Engine, exactly
 * mirroring riskPolling/cycle.ts's role for Risk Intelligence. Fires
 * whenever a new risk assessment appears or an existing one is
 * re-evaluated (both clear/leave-clear the same decisionEvaluatedAt
 * marker via @denarixx/risk-engine's persist path, since Phase 4's
 * persistMatchedRule always updates `updatedAt` - see this cycle's own
 * doc note on staleness below for the one caveat that follows from that).
 *
 * nexus-api's POST /api/v1/decision/evaluate[/batch] exists for
 * on-demand/manual evaluation and calls the exact same decision-engine
 * function, so behaviour is identical regardless of which path
 * triggered it.
 *
 * Staleness note: unlike events.riskEvaluatedAt (which risk-engine only
 * ever sets, on a table this worker exclusively drains), a risk
 * assessment can be *re-evaluated* after a decision has already been
 * generated for it (new correlated evidence, a status change, etc.).
 * Phase 5 does not yet re-clear decisionEvaluatedAt to null on every such
 * re-evaluation - only the initial "never evaluated" case is covered by
 * this queue. Picking up every subsequent risk-assessment change is
 * documented as a known limitation in the Phase 5 final report, not a
 * silent gap.
 */
export async function runDecisionEvaluationCycle(
  db: NexusDb,
  decisionEngine: DecisionEngine,
  logger: pino.Logger,
  batchSize: number
): Promise<DecisionEvaluationCycleResult> {
  const pending = await findPendingDecisionRiskAssessments(db, batchSize);
  const result: DecisionEvaluationCycleResult = { evaluatedCount: 0, skippedCount: 0, failedCount: 0 };

  if (pending.length === 0) return result;

  const tenantContextCache = new Map<string, TenantContext | null>();

  for (const risk of pending) {
    const tenant = await resolveTenantContext(db, risk.tenantId, tenantContextCache);
    if (!tenant) {
      result.skippedCount += 1;
      logger.warn(
        { tenantId: risk.tenantId, riskId: risk.riskId },
        "skipping decision evaluation - tenant has no active API key to resolve a TenantContext from"
      );
      continue;
    }

    try {
      const decision = await decisionEngine.evaluateDecisionForRiskAssessment(tenant, risk.riskId);
      result.evaluatedCount += 1;
      logger.debug(
        { tenantId: risk.tenantId, riskId: risk.riskId, decisionId: decision?.decisionId ?? null },
        "decision evaluation complete"
      );
    } catch (err) {
      result.failedCount += 1;
      logger.error(
        { err, tenantId: risk.tenantId, riskId: risk.riskId },
        "decision evaluation failed for risk assessment - will retry next cycle (decisionEvaluatedAt left null)"
      );
    }
  }

  if (result.evaluatedCount > 0 || result.skippedCount > 0 || result.failedCount > 0) {
    logger.info({ batchSize: pending.length, ...result }, "decision evaluation cycle finished");
  }

  return result;
}
