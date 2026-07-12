import type { EvidenceLink } from "@denarixx/explanation-models";
import { SOURCE_RELIABILITY_PROFILE, type TrustFactor, type TrustScoringWeights } from "@denarixx/trust-models";
import { average, clamp01 } from "./normalize.js";

/**
 * Per-evidence-link reliability, looked up from @denarixx/trust-models'
 * static SOURCE_RELIABILITY_PROFILE - never learned or mutated here, the
 * same "static, documented, no ML" convention @denarixx/risk-models'
 * DEFAULT_CRITICALITY_MULTIPLIERS established.
 */
export function reliabilityOf(link: EvidenceLink): number {
  return SOURCE_RELIABILITY_PROFILE[link.sourceType];
}

/**
 * The "source reliability" trust dimension named by the Phase 7 spec:
 * the average baseline reliability of every distinct evidence source
 * cited. An assessment with no evidence has no basis for trust, so it
 * scores 0 - the same "empty evidence => 0 confidence" convention
 * @denarixx/risk-scoring's computeConfidence already established.
 */
export function computeSourceReliabilityFactor(evidenceLinks: EvidenceLink[], weights: TrustScoringWeights): TrustFactor {
  const reliabilities = evidenceLinks.map(reliabilityOf);
  const normalized = clamp01(average(reliabilities));
  const weight = weights.sourceReliability;
  const sourceTypes = [...new Set(evidenceLinks.map((link) => link.sourceType))].sort();
  return {
    dimension: "source_reliability",
    rawValue: normalized,
    normalized,
    weight,
    contribution: normalized * weight,
    rationale:
      sourceTypes.length > 0
        ? `Average baseline reliability across source type(s): ${sourceTypes.join(", ")}.`
        : "No evidence cited - no basis for source reliability."
  };
}
