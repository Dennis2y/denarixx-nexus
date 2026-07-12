import { z } from "zod";

/**
 * What an ExplainabilityReport is explaining. Exactly two subject kinds
 * exist today (Phase 6): a Risk Assessment (@denarixx/risk-models) or a
 * Decision Assessment (@denarixx/decision-models). A report always
 * references exactly one of riskAssessmentId/decisionAssessmentId - see
 * @denarixx/explainability-engine's persistence layer for the invariant
 * that enforces this.
 */
export const EXPLANATION_SUBJECT_TYPES = ["risk_assessment", "decision_assessment"] as const;
export type ExplanationSubjectType = (typeof EXPLANATION_SUBJECT_TYPES)[number];
export const explanationSubjectTypeSchema = z.enum(EXPLANATION_SUBJECT_TYPES);
