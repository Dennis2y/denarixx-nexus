import type pino from "pino";
import type { NexusDb } from "@denarixx/database";
import type { ExplainabilityEngine } from "@denarixx/explainability-engine";
import type { TenantContext } from "@denarixx/shared-types";
import { findPendingRiskExplanations, findPendingDecisionExplanations } from "./pendingExplanations.js";
import { resolveTenantContext } from "../riskPolling/tenantContext.js";

export interface ExplanationGenerationCycleResult {
  /** Risk + decision assessments actually passed through the explainability engine. */
  generatedCount: number;
  /** Assessments left un-explained this cycle because their tenant currently has no active API key. Retried next cycle. */
  skippedCount: number;
  /** Assessments whose explanation generation threw. Logged and left null too, so they are retried rather than silently lost. */
  failedCount: number;
}

/**
 * One pass over both explanation-generation queues
 * (risk_assessments.explainedAt IS NULL and
 * decision_assessments.explainedAt IS NULL, across every tenant) - the
 * automatic side of the Explainability Engine, mirroring
 * decisionPolling/cycle.ts's role for Phase 5. Fires whenever a new risk
 * or decision assessment appears.
 *
 * "Auto-generating explanations on risk/decision/timeline/correlation
 * changes" (the Phase 6 spec's phrasing) is satisfied by draining these
 * two queues: a timeline/correlation change that actually matters to a
 * risk or decision's assessment already surfaces as a risk-engine
 * re-evaluation (a new/updated risk_assessments row) or a
 * decision-engine re-evaluation (a new/updated decision_assessments
 * row) upstream of this worker - there is no separate raw
 * timeline/correlation queue to poll, exactly as decisionPolling only
 * polls risk_assessments rather than raw events. The one documented
 * staleness caveat decisionPolling/cycle.ts already carries (a
 * re-evaluation of an already-decided risk assessment is not
 * automatically re-queued) applies equally here for explanations.
 *
 * nexus-api's POST /api/v1/explain/risk/:id and
 * /api/v1/explain/decision/:id exist for on-demand/manual generation and
 * call the exact same explainability-engine functions, so behaviour is
 * identical regardless of which path triggered it.
 */
export async function runExplanationGenerationCycle(
  db: NexusDb,
  explainabilityEngine: ExplainabilityEngine,
  logger: pino.Logger,
  batchSize: number
): Promise<ExplanationGenerationCycleResult> {
  const result: ExplanationGenerationCycleResult = { generatedCount: 0, skippedCount: 0, failedCount: 0 };
  const tenantContextCache = new Map<string, TenantContext | null>();

  const pendingRisks = await findPendingRiskExplanations(db, batchSize);
  for (const pending of pendingRisks) {
    const tenant = await resolveTenantContext(db, pending.tenantId, tenantContextCache);
    if (!tenant) {
      result.skippedCount += 1;
      logger.warn(
        { tenantId: pending.tenantId, riskId: pending.riskId },
        "skipping risk explanation generation - tenant has no active API key to resolve a TenantContext from"
      );
      continue;
    }
    try {
      const report = await explainabilityEngine.generateExplanationForRiskAssessment(tenant, pending.riskId);
      result.generatedCount += 1;
      logger.debug(
        { tenantId: pending.tenantId, riskId: pending.riskId, explanationId: report?.explanationId ?? null },
        "risk explanation generation complete"
      );
    } catch (err) {
      result.failedCount += 1;
      logger.error(
        { err, tenantId: pending.tenantId, riskId: pending.riskId },
        "risk explanation generation failed - will retry next cycle (explainedAt left null)"
      );
    }
  }

  const pendingDecisions = await findPendingDecisionExplanations(db, batchSize);
  for (const pending of pendingDecisions) {
    const tenant = await resolveTenantContext(db, pending.tenantId, tenantContextCache);
    if (!tenant) {
      result.skippedCount += 1;
      logger.warn(
        { tenantId: pending.tenantId, decisionId: pending.decisionId },
        "skipping decision explanation generation - tenant has no active API key to resolve a TenantContext from"
      );
      continue;
    }
    try {
      const report = await explainabilityEngine.generateExplanationForDecisionAssessment(tenant, pending.decisionId);
      result.generatedCount += 1;
      logger.debug(
        { tenantId: pending.tenantId, decisionId: pending.decisionId, explanationId: report?.explanationId ?? null },
        "decision explanation generation complete"
      );
    } catch (err) {
      result.failedCount += 1;
      logger.error(
        { err, tenantId: pending.tenantId, decisionId: pending.decisionId },
        "decision explanation generation failed - will retry next cycle (explainedAt left null)"
      );
    }
  }

  if (result.generatedCount > 0 || result.skippedCount > 0 || result.failedCount > 0) {
    logger.info({ batchSize, ...result }, "explanation generation cycle finished");
  }

  return result;
}
