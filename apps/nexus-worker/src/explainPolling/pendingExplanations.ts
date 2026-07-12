import { asc, isNull } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";

export interface PendingRiskExplanation {
  riskId: string;
  tenantId: string;
}

export interface PendingDecisionExplanation {
  decisionId: string;
  tenantId: string;
}

/**
 * Finds risk assessments across *all* tenants that have never had an
 * explanation generated (risk_assessments.explainedAt IS NULL), oldest
 * first - one half of the Explainability Engine's queue, mirroring
 * decisionPolling/pendingRiskAssessments.ts's role for Phase 5.
 * `risk_assessments_explained_at_idx` (see @denarixx/database's
 * riskAssessments schema) keeps this cheap.
 */
export async function findPendingRiskExplanations(db: NexusDb, limit: number): Promise<PendingRiskExplanation[]> {
  const rows = await db
    .select({ riskId: schema.riskAssessments.id, tenantId: schema.riskAssessments.tenantId })
    .from(schema.riskAssessments)
    .where(isNull(schema.riskAssessments.explainedAt))
    .orderBy(asc(schema.riskAssessments.createdAt))
    .limit(limit);
  return rows;
}

/**
 * Finds decision assessments across *all* tenants that have never had an
 * explanation generated (decision_assessments.explainedAt IS NULL),
 * oldest first - the other half of the Explainability Engine's queue.
 * `decision_assessments_explained_at_idx` (see @denarixx/database's
 * decisionAssessments schema) keeps this cheap.
 */
export async function findPendingDecisionExplanations(db: NexusDb, limit: number): Promise<PendingDecisionExplanation[]> {
  const rows = await db
    .select({ decisionId: schema.decisionAssessments.id, tenantId: schema.decisionAssessments.tenantId })
    .from(schema.decisionAssessments)
    .where(isNull(schema.decisionAssessments.explainedAt))
    .orderBy(asc(schema.decisionAssessments.createdAt))
    .limit(limit);
  return rows;
}
