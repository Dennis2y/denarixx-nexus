import type { TrustLevel } from "@denarixx/trust-models";
import type { TrustContext } from "./context.js";

/** Deterministic, template-filled summary - no LLM, no free text beyond fixed placeholders, the same convention every prior phase's summary field follows. */
export function buildTrustSummary(context: TrustContext, trustScore: number, trustLevel: TrustLevel, conflictCount: number): string {
  const subjectLabel =
    context.subjectType === "risk_assessment" ? `risk assessment ${context.subjectId}` : `decision assessment ${context.subjectId}`;
  return `Trust assessment for ${subjectLabel}: ${trustLevel} trust (${(trustScore * 100).toFixed(0)}%), based on ${
    context.explanation.evidenceLinks.length
  } evidence link(s) and ${conflictCount} conflict/gap(s) detected.`;
}
