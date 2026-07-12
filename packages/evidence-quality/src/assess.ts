import type { EvidenceLink } from "@denarixx/explanation-models";
import type { TrustFactor, TrustScoringWeights } from "@denarixx/trust-models";
import { computeEvidenceQuantityFactor } from "./quantity.js";
import { deriveEvidenceQualityScore } from "./quality.js";

export interface EvidenceQualityResult {
  evidenceQuantity: number;
  evidenceQualityScore: number;
  quantityFactor: TrustFactor;
}

/**
 * Single entry point @denarixx/trust-engine calls to get both evidence
 * dimension outputs at once - purely a function of already-computed
 * Phase 6 data (`evidenceLinks`, `evidenceCompleteness`), no I/O, no
 * randomness, same input always produces the same result.
 */
export function assessEvidenceQuality(
  evidenceLinks: EvidenceLink[],
  evidenceCompleteness: number,
  weights: TrustScoringWeights,
  minEvidenceForFullQuantity: number
): EvidenceQualityResult {
  return {
    evidenceQuantity: evidenceLinks.length,
    evidenceQualityScore: deriveEvidenceQualityScore(evidenceCompleteness),
    quantityFactor: computeEvidenceQuantityFactor(evidenceLinks, weights, minEvidenceForFullQuantity)
  };
}
