import type pino from "pino";
import type { NexusDb } from "@denarixx/database";
import type { TrustEngine } from "@denarixx/trust-engine";
import type { TenantContext } from "@denarixx/shared-types";
import { findPendingRiskTrust, findPendingDecisionTrust } from "./pendingTrustAssessments.js";
import { resolveTenantContext } from "../riskPolling/tenantContext.js";

export interface TrustAssessmentGenerationCycleResult {
  /** Risk + decision assessments actually passed through the trust engine. */
  generatedCount: number;
  /** Assessments left un-trusted this cycle because their tenant currently has no active API key. Retried next cycle. */
  skippedCount: number;
  /** Assessments whose trust generation threw. Logged and left null too, so they are retried rather than silently lost. */
  failedCount: number;
}

/**
 * One pass over both trust-generation queues (risk_assessments.explainedAt
 * IS NOT NULL AND trustedAt IS NULL, and the same shape for
 * decision_assessments, across every tenant) - the automatic side of the
 * Trust & Confidence Engine, mirroring explainPolling/cycle.ts's role for
 * Phase 6. Fires whenever a risk or decision assessment finishes being
 * explained.
 *
 * The same staleness caveat every prior polling cycle carries forward
 * unchanged: an assessment's *first* explanation always queues it for
 * trust; a subsequent re-explanation of an already-trusted assessment is
 * not automatically re-queued (`trustedAt` is not re-cleared to `null` on
 * re-explanation). On-demand generation via POST /api/v1/trust/risk|
 * decision/:id always produces a fresh assessment regardless.
 *
 * nexus-api's POST /api/v1/trust/risk/:id and /api/v1/trust/decision/:id
 * exist for on-demand/manual generation and call the exact same
 * trust-engine functions, so behaviour is identical regardless of which
 * path triggered it.
 */
export async function runTrustAssessmentGenerationCycle(
  db: NexusDb,
  trustEngine: TrustEngine,
  logger: pino.Logger,
  batchSize: number
): Promise<TrustAssessmentGenerationCycleResult> {
  const result: TrustAssessmentGenerationCycleResult = { generatedCount: 0, skippedCount: 0, failedCount: 0 };
  const tenantContextCache = new Map<string, TenantContext | null>();

  const pendingRisks = await findPendingRiskTrust(db, batchSize);
  for (const pending of pendingRisks) {
    const tenant = await resolveTenantContext(db, pending.tenantId, tenantContextCache);
    if (!tenant) {
      result.skippedCount += 1;
      logger.warn(
        { tenantId: pending.tenantId, riskId: pending.riskId },
        "skipping risk trust assessment generation - tenant has no active API key to resolve a TenantContext from"
      );
      continue;
    }
    try {
      const assessment = await trustEngine.generateTrustAssessmentForRiskAssessment(tenant, pending.riskId);
      result.generatedCount += 1;
      logger.debug(
        { tenantId: pending.tenantId, riskId: pending.riskId, trustId: assessment?.trustId ?? null },
        "risk trust assessment generation complete"
      );
    } catch (err) {
      result.failedCount += 1;
      logger.error(
        { err, tenantId: pending.tenantId, riskId: pending.riskId },
        "risk trust assessment generation failed - will retry next cycle (trustedAt left null)"
      );
    }
  }

  const pendingDecisions = await findPendingDecisionTrust(db, batchSize);
  for (const pending of pendingDecisions) {
    const tenant = await resolveTenantContext(db, pending.tenantId, tenantContextCache);
    if (!tenant) {
      result.skippedCount += 1;
      logger.warn(
        { tenantId: pending.tenantId, decisionId: pending.decisionId },
        "skipping decision trust assessment generation - tenant has no active API key to resolve a TenantContext from"
      );
      continue;
    }
    try {
      const assessment = await trustEngine.generateTrustAssessmentForDecisionAssessment(tenant, pending.decisionId);
      result.generatedCount += 1;
      logger.debug(
        { tenantId: pending.tenantId, decisionId: pending.decisionId, trustId: assessment?.trustId ?? null },
        "decision trust assessment generation complete"
      );
    } catch (err) {
      result.failedCount += 1;
      logger.error(
        { err, tenantId: pending.tenantId, decisionId: pending.decisionId },
        "decision trust assessment generation failed - will retry next cycle (trustedAt left null)"
      );
    }
  }

  if (result.generatedCount > 0 || result.skippedCount > 0 || result.failedCount > 0) {
    logger.info({ batchSize, ...result }, "trust assessment generation cycle finished");
  }

  return result;
}
