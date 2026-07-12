import type { TrustFactor, TrustLevel, TrustLevelThresholds } from "@denarixx/trust-models";
import { TRUST_LEVELS } from "@denarixx/trust-models";
import type { TrustFactorSet } from "./inputs.js";
import { clamp01 } from "./normalize.js";

export interface TrustScoringResult {
  score: number;
  level: TrustLevel;
  factors: TrustFactor[];
}

/**
 * Deterministic 0-1 weighted trust score. Four factors
 * (evidence_quantity, source_reliability, agreement, freshness)
 * contribute positively, exactly like @denarixx/risk-scoring's weighted
 * sum. The fifth, conflict_penalty, is the one dimension the Phase 7 spec
 * names as a *penalty* (@denarixx/conflict-analysis documents this at its
 * own point of computation) - it is credited as "full marks when there is
 * no penalty, zero marks when the penalty is maxed" (`penaltyWeight -
 * penaltyContribution`) rather than added, so a higher conflict_penalty
 * factor always pulls the score down, never up. Normalizing by the sum of
 * all five weights (not assumed to already sum to 1) keeps the result in
 * [0,1] regardless of the tenant's configured weights - the same
 * "weights are relative, not required to sum to 1" convention
 * risk-scoring's own weights use.
 */
export function computeTrustScore(factors: TrustFactorSet, levelThresholds: TrustLevelThresholds): TrustScoringResult {
  const positiveFactors = [factors.evidenceQuantity, factors.sourceReliability, factors.agreement, factors.freshness];
  const positiveContribution = positiveFactors.reduce((sum, f) => sum + f.contribution, 0);
  const positiveWeight = positiveFactors.reduce((sum, f) => sum + f.weight, 0);

  const penaltyWeight = factors.conflictPenalty.weight;
  const penaltyCredit = penaltyWeight - factors.conflictPenalty.contribution;

  const totalWeight = positiveWeight + penaltyWeight;
  const normalizedScore = totalWeight > 0 ? clamp01((positiveContribution + penaltyCredit) / totalWeight) : 0;

  return {
    score: normalizedScore,
    level: scoreToTrustLevel(normalizedScore, levelThresholds),
    factors: [...positiveFactors, factors.conflictPenalty]
  };
}

/**
 * Highest level whose threshold the score meets or exceeds - VERY_HIGH
 * checked first, the same "highest qualifying tier wins" convention
 * @denarixx/risk-scoring's scoreToRiskLevel established.
 */
export function scoreToTrustLevel(score: number, thresholds: TrustLevelThresholds): TrustLevel {
  const order = [...TRUST_LEVELS].reverse();
  for (const level of order) {
    if (score >= thresholds[level]) return level;
  }
  return "VERY_LOW";
}
