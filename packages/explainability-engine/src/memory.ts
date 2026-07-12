import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { generateExplanationForRiskAssessment, generateExplanationForDecisionAssessment, type GenerateExplanationOptions } from "./evaluate.js";
import {
  getExplanation,
  getExplanationBySubject,
  listExplanations,
  getReasoningStepsList,
  getEvidenceLinksList,
  getRuleMatchesList,
  getPolicyMatchesList,
  type ListExplanationsParams
} from "./reads.js";
import { gatherContextForRiskAssessment, gatherContextForDecisionAssessment } from "./context.js";
import { replayExplanation } from "./replay.js";
import type { ExplanationSubjectType } from "@denarixx/explanation-models";

/** Single entry point nexus-api (and nexus-worker) uses to reach the Explainability Engine, mirroring @denarixx/decision-engine's createDecisionEngine pattern. */
export function createExplainabilityEngine(db: NexusDb) {
  return {
    generateExplanationForRiskAssessment: (tenant: TenantContext, riskAssessmentId: string, options?: GenerateExplanationOptions) =>
      generateExplanationForRiskAssessment(db, tenant, riskAssessmentId, options),
    generateExplanationForDecisionAssessment: (tenant: TenantContext, decisionAssessmentId: string, options?: GenerateExplanationOptions) =>
      generateExplanationForDecisionAssessment(db, tenant, decisionAssessmentId, options),
    getExplanation: (tenant: TenantContext, explanationId: string) => getExplanation(db, tenant, explanationId),
    getExplanationBySubject: (tenant: TenantContext, subjectType: ExplanationSubjectType, subjectId: string) =>
      getExplanationBySubject(db, tenant, subjectType, subjectId),
    listExplanations: (tenant: TenantContext, params: ListExplanationsParams) => listExplanations(db, tenant, params),
    getReasoningSteps: (tenant: TenantContext, explanationId: string) => getReasoningStepsList(db, tenant, explanationId),
    getEvidenceLinks: (tenant: TenantContext, explanationId: string) => getEvidenceLinksList(db, tenant, explanationId),
    getRuleMatches: (tenant: TenantContext, explanationId: string) => getRuleMatchesList(db, tenant, explanationId),
    getPolicyMatches: (tenant: TenantContext, explanationId: string) => getPolicyMatchesList(db, tenant, explanationId),
    gatherContextForRiskAssessment: (tenant: TenantContext, riskAssessmentId: string) =>
      gatherContextForRiskAssessment(db, tenant, riskAssessmentId),
    gatherContextForDecisionAssessment: (tenant: TenantContext, decisionAssessmentId: string) =>
      gatherContextForDecisionAssessment(db, tenant, decisionAssessmentId),
    replayExplanation
  };
}

export type ExplainabilityEngine = ReturnType<typeof createExplainabilityEngine>;
