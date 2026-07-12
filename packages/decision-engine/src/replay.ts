import { and, asc, eq, gte, lte } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { DecisionAssessment } from "@denarixx/decision-models";
import { evaluateDecisionForRiskAssessment, type EvaluateDecisionOptions } from "./evaluate.js";

export interface ReplayDecisionParams {
  systemId?: string;
  createdFrom?: string;
  createdTo?: string;
}

export interface ReplayDecisionResult {
  evaluatedRiskAssessmentCount: number;
  decisions: DecisionAssessment[];
}

/**
 * Safely re-runs decision evaluation over an already-existing set of risk
 * assessments, oldest first - useful after editing decision policies or
 * ranking weights, to backfill decisions with the new configuration
 * without waiting for new risk assessments to arrive. Mirrors
 * @denarixx/risk-engine's replayHistoricalEvaluation in spirit and
 * safety guarantee: evaluateDecisionForRiskAssessment is a pure,
 * deterministic function of already-persisted data plus the injected
 * `now`, and persist.ts's upsert-by-(tenantId, riskAssessmentId) logic
 * means re-running over the same range never creates duplicate decision
 * rows - it only re-affirms/updates the existing one (recording another
 * decision_history entry each time, the expected cost of re-running a
 * replay, not a bug). Never overwrites an approved/executed decision,
 * exactly as evaluateDecisionForRiskAssessment already guarantees for
 * any single call.
 */
export async function replayHistoricalDecisionEvaluation(
  db: NexusDb,
  tenant: TenantContext,
  params: ReplayDecisionParams,
  options: EvaluateDecisionOptions = {}
): Promise<ReplayDecisionResult> {
  const conditions = [eq(schema.riskAssessments.tenantId, tenant.tenantId)];
  if (params.systemId) conditions.push(eq(schema.riskAssessments.systemId, params.systemId));
  if (params.createdFrom) conditions.push(gte(schema.riskAssessments.createdAt, new Date(params.createdFrom)));
  if (params.createdTo) conditions.push(lte(schema.riskAssessments.createdAt, new Date(params.createdTo)));

  const rows = await db
    .select({ id: schema.riskAssessments.id })
    .from(schema.riskAssessments)
    .where(and(...conditions))
    .orderBy(asc(schema.riskAssessments.createdAt));

  let evaluatedRiskAssessmentCount = 0;
  const decisions: DecisionAssessment[] = [];
  for (const row of rows) {
    const decision = await evaluateDecisionForRiskAssessment(db, tenant, row.id, options);
    evaluatedRiskAssessmentCount += 1;
    if (decision) decisions.push(decision);
  }

  return { evaluatedRiskAssessmentCount, decisions };
}
