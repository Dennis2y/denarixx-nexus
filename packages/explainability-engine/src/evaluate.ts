import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { ExplainabilityReport } from "@denarixx/explanation-models";
import { gatherContextForRiskAssessment, gatherContextForDecisionAssessment } from "./context.js";
import { generateAndPersistExplanation } from "./persist.js";

export interface GenerateExplanationOptions {
  now?: string;
}

/** Generates (or re-generates) the ExplainabilityReport for one risk assessment. Returns null when the risk assessment does not exist for this tenant. */
export async function generateExplanationForRiskAssessment(
  db: NexusDb,
  tenant: TenantContext,
  riskAssessmentId: string,
  options: GenerateExplanationOptions = {}
): Promise<ExplainabilityReport | null> {
  const context = await gatherContextForRiskAssessment(db, tenant, riskAssessmentId);
  if (!context) return null;
  return generateAndPersistExplanation(db, tenant, context, options.now ?? new Date().toISOString());
}

/** Generates (or re-generates) the ExplainabilityReport for one decision assessment. Returns null when the decision assessment (or its underlying risk assessment) does not exist for this tenant. */
export async function generateExplanationForDecisionAssessment(
  db: NexusDb,
  tenant: TenantContext,
  decisionAssessmentId: string,
  options: GenerateExplanationOptions = {}
): Promise<ExplainabilityReport | null> {
  const context = await gatherContextForDecisionAssessment(db, tenant, decisionAssessmentId);
  if (!context) return null;
  return generateAndPersistExplanation(db, tenant, context, options.now ?? new Date().toISOString());
}
