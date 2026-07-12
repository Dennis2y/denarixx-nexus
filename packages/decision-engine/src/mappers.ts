import type { schema } from "@denarixx/database";
import {
  decisionOptionSchema,
  type DecisionAssessment,
  type DecisionOption,
  type DecisionHistoryEntry,
  type DecisionApproval,
  type DecisionFeedbackRecord,
  type DecisionSimulationResult,
  type DecisionPolicyDefinition,
  type DecisionReasoningStep,
  type DecisionEvidenceItem,
  type TradeOffAnalysis,
  type ApprovalRequirement,
  type ExecutionConstraints
} from "@denarixx/decision-models";

export function toDecisionAssessment(row: typeof schema.decisionAssessments.$inferSelect): DecisionAssessment {
  return {
    decisionId: row.id,
    tenantId: row.tenantId,
    systemId: row.systemId,
    entityId: row.entityId,
    riskAssessmentId: row.riskAssessmentId,
    decisionType: row.decisionType,
    decisionStatus: row.decisionStatus,
    decisionScore: row.decisionScore,
    confidence: row.confidence,
    priority: row.priority,
    recommendedAction: row.recommendedAction as DecisionOption,
    alternativeActions: row.alternativeActions as DecisionOption[],
    reasoningTrace: row.reasoningTrace as DecisionReasoningStep[],
    supportingEvidence: row.supportingEvidence as DecisionEvidenceItem[],
    tradeOffAnalysis: row.tradeOffAnalysis as TradeOffAnalysis,
    estimatedImpact: row.estimatedImpact,
    estimatedCost: row.estimatedCost,
    estimatedBenefit: row.estimatedBenefit,
    estimatedRiskReduction: row.estimatedRiskReduction,
    requiredApprovals: row.requiredApprovals as ApprovalRequirement[],
    rollbackStrategy: row.rollbackStrategy,
    executionConstraints: row.executionConstraints as ExecutionConstraints,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toDecisionOptionFromRow(row: typeof schema.decisionOptions.$inferSelect): DecisionOption {
  const parsed = decisionOptionSchema.safeParse({
    decisionType: row.decisionType,
    description: row.description,
    pros: row.pros,
    cons: row.cons,
    estimatedImpact: row.estimatedImpact,
    estimatedCost: row.estimatedCost,
    estimatedBenefit: row.estimatedBenefit,
    estimatedRiskReduction: row.estimatedRiskReduction,
    policyCompliant: row.policyCompliant,
    requiredApprovals: row.requiredApprovals,
    rankScore: row.rankScore,
    rank: row.rank,
    isRecommended: row.isRecommended
  });
  if (!parsed.success) {
    throw new Error(`Corrupt decision_options row ${row.id}: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function toDecisionHistoryEntry(row: typeof schema.decisionHistory.$inferSelect): DecisionHistoryEntry {
  return {
    id: row.id,
    decisionId: row.decisionId,
    tenantId: row.tenantId,
    previousStatus: row.previousStatus,
    newStatus: row.newStatus,
    previousDecisionType: row.previousDecisionType,
    newDecisionType: row.newDecisionType,
    previousScore: row.previousScore,
    newScore: row.newScore,
    changeReason: row.changeReason,
    actor: row.actor,
    createdAt: row.createdAt.toISOString()
  };
}

export function toDecisionApproval(row: typeof schema.decisionApprovals.$inferSelect): DecisionApproval {
  return {
    id: row.id,
    decisionId: row.decisionId,
    tenantId: row.tenantId,
    apiKeyId: row.apiKeyId,
    role: row.role,
    status: row.status,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function toDecisionFeedbackRecord(row: typeof schema.decisionFeedback.$inferSelect): DecisionFeedbackRecord {
  return {
    id: row.id,
    decisionId: row.decisionId,
    tenantId: row.tenantId,
    apiKeyId: row.apiKeyId,
    feedback: row.feedback,
    comment: row.comment,
    createdAt: row.createdAt.toISOString()
  };
}

export function toDecisionSimulationResult(row: typeof schema.decisionSimulations.$inferSelect): DecisionSimulationResult {
  return {
    simulationId: row.id,
    tenantId: row.tenantId,
    decisionId: row.decisionId,
    riskAssessmentId: row.riskAssessmentId,
    decisionType: row.decisionType,
    expectedOutcome: row.expectedOutcome,
    estimatedRiskReduction: row.estimatedRiskReduction,
    estimatedOperationalImpact: row.estimatedOperationalImpact,
    assumptions: row.assumptions,
    createdAt: row.createdAt.toISOString()
  };
}

export function toDecisionPolicyDefinition(row: typeof schema.decisionPolicies.$inferSelect): DecisionPolicyDefinition {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description,
    policyType: row.policyType,
    conditions: row.conditions as DecisionPolicyDefinition["conditions"],
    effect: row.effect,
    effectParams: row.effectParams as DecisionPolicyDefinition["effectParams"],
    enabled: row.enabled,
    priority: row.priority,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}
