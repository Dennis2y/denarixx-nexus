import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { TrustSubjectType } from "@denarixx/trust-models";
import {
  generateTrustAssessmentForRiskAssessment,
  generateTrustAssessmentForDecisionAssessment,
  type GenerateTrustAssessmentOptions
} from "./evaluate.js";
import {
  getTrustAssessment,
  getTrustAssessmentBySubject,
  listTrustAssessments,
  getTrustFactorsList,
  getTrustConflictsList,
  type ListTrustAssessmentsParams
} from "./reads.js";
import { gatherContextForRiskAssessment, gatherContextForDecisionAssessment } from "./context.js";
import { replayTrustAssessment } from "./replay.js";

/** Single entry point nexus-api (and nexus-worker) uses to reach the Trust & Confidence Engine, mirroring @denarixx/explainability-engine's createExplainabilityEngine pattern. */
export function createTrustEngine(db: NexusDb) {
  return {
    generateTrustAssessmentForRiskAssessment: (
      tenant: TenantContext,
      riskAssessmentId: string,
      options?: GenerateTrustAssessmentOptions
    ) => generateTrustAssessmentForRiskAssessment(db, tenant, riskAssessmentId, options),
    generateTrustAssessmentForDecisionAssessment: (
      tenant: TenantContext,
      decisionAssessmentId: string,
      options?: GenerateTrustAssessmentOptions
    ) => generateTrustAssessmentForDecisionAssessment(db, tenant, decisionAssessmentId, options),
    getTrustAssessment: (tenant: TenantContext, trustId: string) => getTrustAssessment(db, tenant, trustId),
    getTrustAssessmentBySubject: (tenant: TenantContext, subjectType: TrustSubjectType, subjectId: string) =>
      getTrustAssessmentBySubject(db, tenant, subjectType, subjectId),
    listTrustAssessments: (tenant: TenantContext, params: ListTrustAssessmentsParams) => listTrustAssessments(db, tenant, params),
    getTrustFactors: (tenant: TenantContext, trustId: string) => getTrustFactorsList(db, tenant, trustId),
    getTrustConflicts: (tenant: TenantContext, trustId: string) => getTrustConflictsList(db, tenant, trustId),
    gatherContextForRiskAssessment: (tenant: TenantContext, riskAssessmentId: string) =>
      gatherContextForRiskAssessment(db, tenant, riskAssessmentId),
    gatherContextForDecisionAssessment: (tenant: TenantContext, decisionAssessmentId: string) =>
      gatherContextForDecisionAssessment(db, tenant, decisionAssessmentId),
    replayTrustAssessment
  };
}

export type TrustEngine = ReturnType<typeof createTrustEngine>;
