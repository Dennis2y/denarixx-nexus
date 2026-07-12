import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { ExplainabilityReport } from "@denarixx/explanation-models";
import type { TrustSubjectType } from "@denarixx/trust-models";
import { getExplanationBySubject } from "@denarixx/explainability-engine";

/**
 * Everything @denarixx/trust-engine needs to score trust for one subject.
 * Per `docs/architecture.md`'s "Readiness for Phase 7", this is built
 * entirely from the subject's own already-generated
 * ExplainabilityReport (`evidenceLinks`, `ruleMatches`, `policyMatches`,
 * `limitations`, `confidence`, `evidenceCompleteness`) - trust-engine
 * never queries risk-engine/decision-engine directly, the same
 * "depend on the adjacent stage's read functions, never re-derive"
 * convention @denarixx/explainability-engine itself established relative
 * to risk-engine/decision-engine.
 */
export interface TrustContext {
  subjectType: TrustSubjectType;
  subjectId: string;
  explanation: ExplainabilityReport;
}

/**
 * Gathers trust context for a risk assessment. Returns null when the risk
 * assessment has no explanation yet (Phase 6 must run first) - the same
 * ordering constraint the pipeline's own stage sequence
 * (`docs/intelligence-pipeline.md`) already documents.
 */
export async function gatherContextForRiskAssessment(
  db: NexusDb,
  tenant: TenantContext,
  riskAssessmentId: string
): Promise<TrustContext | null> {
  const explanation = await getExplanationBySubject(db, tenant, "risk_assessment", riskAssessmentId);
  if (!explanation) return null;
  return { subjectType: "risk_assessment", subjectId: riskAssessmentId, explanation };
}

/**
 * Gathers trust context for a decision assessment. Returns null when the
 * decision assessment has no explanation yet.
 */
export async function gatherContextForDecisionAssessment(
  db: NexusDb,
  tenant: TenantContext,
  decisionAssessmentId: string
): Promise<TrustContext | null> {
  const explanation = await getExplanationBySubject(db, tenant, "decision_assessment", decisionAssessmentId);
  if (!explanation) return null;
  return { subjectType: "decision_assessment", subjectId: decisionAssessmentId, explanation };
}
