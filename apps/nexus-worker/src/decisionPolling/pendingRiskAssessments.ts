import { asc, isNull } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";

export interface PendingRiskAssessment {
  /** risk_assessments.id - what @denarixx/decision-engine's evaluateDecisionForRiskAssessment expects (risk assessments have no separate public/internal id split, unlike events). */
  riskId: string;
  tenantId: string;
}

/**
 * Finds risk assessments across *all* tenants that have never had a
 * decision generated (risk_assessments.decisionEvaluatedAt IS NULL),
 * oldest first - the Decision Intelligence Engine's queue, exactly
 * mirroring riskPolling/pendingEvents.ts's role for Risk Intelligence in
 * Phase 4. `risk_assessments_decision_evaluated_at_idx` (see
 * @denarixx/database's riskAssessments schema) keeps this cheap.
 */
export async function findPendingDecisionRiskAssessments(db: NexusDb, limit: number): Promise<PendingRiskAssessment[]> {
  const rows = await db
    .select({ riskId: schema.riskAssessments.id, tenantId: schema.riskAssessments.tenantId })
    .from(schema.riskAssessments)
    .where(isNull(schema.riskAssessments.decisionEvaluatedAt))
    .orderBy(asc(schema.riskAssessments.createdAt))
    .limit(limit);

  return rows;
}
