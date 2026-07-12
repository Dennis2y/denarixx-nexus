import { z } from "zod";

/**
 * What a TrustAssessment is scoring. Exactly the same two subject kinds as
 * @denarixx/explanation-models' ExplanationSubjectType (Phase 6) - a Risk
 * Assessment (@denarixx/risk-models) or a Decision Assessment
 * (@denarixx/decision-models). A trust assessment always references
 * exactly one of riskAssessmentId/decisionAssessmentId - see
 * @denarixx/trust-engine's persistence layer for the invariant that
 * enforces this.
 */
export const TRUST_SUBJECT_TYPES = ["risk_assessment", "decision_assessment"] as const;
export type TrustSubjectType = (typeof TRUST_SUBJECT_TYPES)[number];
export const trustSubjectTypeSchema = z.enum(TRUST_SUBJECT_TYPES);
