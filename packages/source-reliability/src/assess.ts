import type { EvidenceLink } from "@denarixx/explanation-models";
import type { TrustFactor, TrustScoringWeights } from "@denarixx/trust-models";
import { computeSourceReliabilityFactor } from "./reliability.js";

export interface SourceReliabilityResult {
  sourceReliabilityScore: number;
  reliabilityFactor: TrustFactor;
}

/**
 * Single entry point @denarixx/trust-engine calls to get the source
 * reliability dimension output - purely a function of already-computed
 * Phase 6 evidence links, no I/O, no randomness.
 */
export function assessSourceReliability(evidenceLinks: EvidenceLink[], weights: TrustScoringWeights): SourceReliabilityResult {
  const reliabilityFactor = computeSourceReliabilityFactor(evidenceLinks, weights);
  return {
    sourceReliabilityScore: reliabilityFactor.normalized,
    reliabilityFactor
  };
}
