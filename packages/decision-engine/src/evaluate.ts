import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { DecisionAssessment } from "@denarixx/decision-models";
import { gatherDecisionEvaluationContext } from "./context.js";
import { evaluateAndPersistDecision } from "./persist.js";

export interface EvaluateDecisionOptions {
  /** Evaluation-time "now", for deterministic behaviour and historical replay - defaults to the real current time. */
  now?: string;
}

/**
 * Evaluates and persists a decision for one risk assessment. Returns
 * null when the risk assessment does not exist for this tenant (mirrors
 * @denarixx/risk-engine's evaluateRiskForEvent null-context convention).
 */
export async function evaluateDecisionForRiskAssessment(
  db: NexusDb,
  tenant: TenantContext,
  riskAssessmentId: string,
  options: EvaluateDecisionOptions = {}
): Promise<DecisionAssessment | null> {
  const now = options.now ?? new Date().toISOString();
  const context = await gatherDecisionEvaluationContext(db, tenant, riskAssessmentId);
  if (!context) return null;
  return evaluateAndPersistDecision(db, tenant, context, now);
}

/** Evaluates a batch of risk assessments, one at a time and in array order. A missing/foreign risk assessment id is skipped rather than aborting the whole batch. */
export async function evaluateDecisionBatch(
  db: NexusDb,
  tenant: TenantContext,
  riskAssessmentIds: string[],
  options: EvaluateDecisionOptions = {}
): Promise<DecisionAssessment[]> {
  const results: DecisionAssessment[] = [];
  for (const riskAssessmentId of riskAssessmentIds) {
    const decision = await evaluateDecisionForRiskAssessment(db, tenant, riskAssessmentId, options);
    if (decision) results.push(decision);
  }
  return results;
}
