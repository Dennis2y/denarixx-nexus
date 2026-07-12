import type { ReasoningStep } from "@denarixx/explanation-models";

/** Fraction (0-1) of reasoning steps that cite at least one piece of evidence - the report's evidenceCompleteness field. A chain with no steps is vacuously complete (1). */
export function computeEvidenceCompleteness(reasoningChain: ReasoningStep[]): number {
  if (reasoningChain.length === 0) return 1;
  const withEvidence = reasoningChain.filter((step) => step.evidenceIds.length > 0).length;
  return withEvidence / reasoningChain.length;
}
