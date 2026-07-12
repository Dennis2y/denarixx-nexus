import { and, asc, isNotNull, isNull } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";

export interface PendingRiskTrust {
  riskId: string;
  tenantId: string;
}

export interface PendingDecisionTrust {
  decisionId: string;
  tenantId: string;
}

/**
 * Finds risk assessments across *all* tenants that have already been
 * explained but never had a trust assessment generated
 * (risk_assessments.explainedAt IS NOT NULL AND trustedAt IS NULL),
 * oldest first - one half of the Trust & Confidence Engine's queue,
 * mirroring explainPolling/pendingExplanations.ts's role for Phase 6. The
 * `explainedAt IS NOT NULL` condition is the one difference from
 * explainedAt's own queue: trust-engine's context gathering depends on an
 * explanation already existing (see @denarixx/trust-engine's context.ts),
 * so a risk assessment that has not been explained yet is deliberately
 * left out of this queue rather than picked up and immediately skipped.
 * `risk_assessments_trusted_at_idx`/`risk_assessments_explained_at_idx`
 * (see @denarixx/database's riskAssessments schema) keep this cheap.
 */
export async function findPendingRiskTrust(db: NexusDb, limit: number): Promise<PendingRiskTrust[]> {
  const rows = await db
    .select({ riskId: schema.riskAssessments.id, tenantId: schema.riskAssessments.tenantId })
    .from(schema.riskAssessments)
    .where(and(isNotNull(schema.riskAssessments.explainedAt), isNull(schema.riskAssessments.trustedAt)))
    .orderBy(asc(schema.riskAssessments.createdAt))
    .limit(limit);
  return rows;
}

/**
 * Finds decision assessments across *all* tenants that have already been
 * explained but never had a trust assessment generated
 * (decision_assessments.explainedAt IS NOT NULL AND trustedAt IS NULL),
 * oldest first - the other half of the Trust & Confidence Engine's queue.
 */
export async function findPendingDecisionTrust(db: NexusDb, limit: number): Promise<PendingDecisionTrust[]> {
  const rows = await db
    .select({ decisionId: schema.decisionAssessments.id, tenantId: schema.decisionAssessments.tenantId })
    .from(schema.decisionAssessments)
    .where(and(isNotNull(schema.decisionAssessments.explainedAt), isNull(schema.decisionAssessments.trustedAt)))
    .orderBy(asc(schema.decisionAssessments.createdAt))
    .limit(limit);
  return rows;
}
