import type { EvidenceLink } from "@denarixx/explanation-models";
import type { TrustFactor, TrustScoringWeights } from "@denarixx/trust-models";
import { average, clamp01, timeDecayFactor } from "./normalize.js";

/**
 * The "freshness" trust dimension named by the Phase 7 spec: the average
 * decayed freshness (same exponential time-decay shape
 * @denarixx/risk-scoring's timeDecay factor established) of every cited
 * evidence link, relative to `now`. No evidence at all has no basis for
 * freshness and scores 0, the same "empty evidence => 0" convention
 * @denarixx/source-reliability already established.
 */
export function computeFreshnessFactor(
  evidenceLinks: EvidenceLink[],
  now: string,
  freshnessHalfLifeMinutes: number,
  weights: TrustScoringWeights
): TrustFactor {
  const decays = evidenceLinks.map((link) => timeDecayFactor(link.capturedAt, now, freshnessHalfLifeMinutes));
  const normalized = clamp01(average(decays));
  const weight = weights.freshness;
  return {
    dimension: "freshness",
    rawValue: normalized,
    normalized,
    weight,
    contribution: normalized * weight,
    rationale:
      evidenceLinks.length > 0
        ? `Average decayed freshness across ${evidenceLinks.length} evidence link(s), half-life ${freshnessHalfLifeMinutes}m.`
        : "No evidence cited - no basis for freshness."
  };
}
