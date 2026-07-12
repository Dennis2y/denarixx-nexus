import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { DecisionPolicyInput, DecisionSimulateInput, DecisionFeedbackInput } from "@denarixx/decision-models";
import { evaluateDecisionForRiskAssessment, evaluateDecisionBatch, type EvaluateDecisionOptions } from "./evaluate.js";
import { replayHistoricalDecisionEvaluation, type ReplayDecisionParams } from "./replay.js";
import { simulateAndPersistDecision } from "./simulate.js";
import {
  getDecisionAssessment,
  listDecisionAssessments,
  getDecisionOptionsList,
  getDecisionHistoryList,
  type ListDecisionAssessmentsParams
} from "./reads.js";
import { listEnabledPolicies, listAllPolicies, createPolicy, seedDefaultPoliciesForTenant } from "./policies.js";
import { listDecisionApprovals, resolveDecisionApproval, type ResolveApprovalInput } from "./approvals.js";
import { recordDecisionFeedback } from "./feedback.js";

/** Single entry point nexus-api (and nexus-worker) uses to reach the Decision Intelligence Engine, mirroring @denarixx/risk-engine's createRiskEngine pattern. */
export function createDecisionEngine(db: NexusDb) {
  return {
    evaluateDecisionForRiskAssessment: (tenant: TenantContext, riskAssessmentId: string, options?: EvaluateDecisionOptions) =>
      evaluateDecisionForRiskAssessment(db, tenant, riskAssessmentId, options),
    evaluateDecisionBatch: (tenant: TenantContext, riskAssessmentIds: string[], options?: EvaluateDecisionOptions) =>
      evaluateDecisionBatch(db, tenant, riskAssessmentIds, options),
    replayHistoricalDecisionEvaluation: (tenant: TenantContext, params: ReplayDecisionParams, options?: EvaluateDecisionOptions) =>
      replayHistoricalDecisionEvaluation(db, tenant, params, options),
    simulateDecision: (tenant: TenantContext, input: DecisionSimulateInput) => simulateAndPersistDecision(db, tenant, input),
    getDecisionAssessment: (tenant: TenantContext, decisionId: string) => getDecisionAssessment(db, tenant, decisionId),
    listDecisionAssessments: (tenant: TenantContext, params: ListDecisionAssessmentsParams) => listDecisionAssessments(db, tenant, params),
    getDecisionOptions: (tenant: TenantContext, decisionId: string) => getDecisionOptionsList(db, tenant, decisionId),
    getDecisionHistory: (tenant: TenantContext, decisionId: string) => getDecisionHistoryList(db, tenant, decisionId),
    listDecisionApprovals: (tenant: TenantContext, decisionId: string) => listDecisionApprovals(db, tenant, decisionId),
    resolveDecisionApproval: (tenant: TenantContext, decisionId: string, approvalId: string, input: ResolveApprovalInput, now?: string) =>
      resolveDecisionApproval(db, tenant, decisionId, approvalId, input, now ?? new Date().toISOString()),
    recordDecisionFeedback: (tenant: TenantContext, decisionId: string, apiKeyId: string, input: DecisionFeedbackInput) =>
      recordDecisionFeedback(db, tenant, decisionId, apiKeyId, input),
    listEnabledPolicies: (tenant: TenantContext) => listEnabledPolicies(db, tenant),
    listAllPolicies: (tenant: TenantContext) => listAllPolicies(db, tenant),
    createPolicy: (tenant: TenantContext, input: DecisionPolicyInput) => createPolicy(db, tenant, input),
    seedDefaultPolicies: (tenant: TenantContext, defaults: DecisionPolicyInput[]) => seedDefaultPoliciesForTenant(db, tenant, defaults)
  };
}

export type DecisionEngine = ReturnType<typeof createDecisionEngine>;
