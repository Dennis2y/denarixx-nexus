import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { RiskRuleInput } from "@denarixx/risk-models";
import { evaluateRiskForEvent, evaluateRiskBatch, type EvaluateRiskOptions } from "./evaluate.js";
import { replayHistoricalEvaluation, type ReplayHistoricalParams } from "./replay.js";
import { getRiskAssessment, listRiskAssessments, getRiskEvidenceList, getRiskHistoryList, type ListRiskAssessmentsParams } from "./reads.js";
import { listEnabledRules, listAllRules, createRule, seedDefaultRulesForTenant } from "./rules.js";

/** Single entry point nexus-api (and nexus-worker) uses to reach the Risk Intelligence Engine, mirroring the createOperationalMemory/createIncidentIntelligence pattern. */
export function createRiskEngine(db: NexusDb) {
  return {
    evaluateRiskForEvent: (tenant: TenantContext, eventId: string, options?: EvaluateRiskOptions) =>
      evaluateRiskForEvent(db, tenant, eventId, options),
    evaluateRiskBatch: (tenant: TenantContext, eventIds: string[], options?: EvaluateRiskOptions) =>
      evaluateRiskBatch(db, tenant, eventIds, options),
    replayHistoricalEvaluation: (tenant: TenantContext, params: ReplayHistoricalParams, options?: EvaluateRiskOptions) =>
      replayHistoricalEvaluation(db, tenant, params, options),
    getRiskAssessment: (tenant: TenantContext, riskId: string) => getRiskAssessment(db, tenant, riskId),
    listRiskAssessments: (tenant: TenantContext, params: ListRiskAssessmentsParams) => listRiskAssessments(db, tenant, params),
    getRiskEvidence: (tenant: TenantContext, riskId: string) => getRiskEvidenceList(db, tenant, riskId),
    getRiskHistory: (tenant: TenantContext, riskId: string) => getRiskHistoryList(db, tenant, riskId),
    listEnabledRules: (tenant: TenantContext) => listEnabledRules(db, tenant),
    listAllRules: (tenant: TenantContext) => listAllRules(db, tenant),
    createRule: (tenant: TenantContext, input: RiskRuleInput) => createRule(db, tenant, input),
    seedDefaultRules: (tenant: TenantContext, defaults: RiskRuleInput[]) => seedDefaultRulesForTenant(db, tenant, defaults)
  };
}

export type RiskEngine = ReturnType<typeof createRiskEngine>;
