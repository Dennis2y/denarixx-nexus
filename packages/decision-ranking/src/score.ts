import type { RankingCandidate } from "./candidate.js";
import { DEFAULT_MAX_DOWNTIME_MINUTES, NEUTRAL_TENANT_PREFERENCE, type RankingContext } from "./context.js";

/** Clamp any number into [0, 1] - defensive against slightly out-of-range inputs (e.g. a preference of exactly 1 or a downtime of 0). */
function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * The ten named factors from the Phase 5 spec's "DECISION RANKING"
 * section, each mapped to a "goodness" value in [0, 1] where higher is
 * always better - the layer that turns raw candidate/context numbers
 * (which use varied conventions - e.g. estimatedCost where *lower* is
 * better) into a single consistent direction the weighted sum can use.
 */
export interface RankingFactorBreakdown {
  riskReduction: number;
  implementationCost: number;
  operationalImpact: number;
  estimatedDowntime: number;
  confidence: number;
  historicalEffectiveness: number;
  policyCompliance: number;
  businessPriority: number;
  timeSensitivity: number;
  tenantPreference: number;
}

export function computeFactorBreakdown(candidate: RankingCandidate, context: RankingContext): RankingFactorBreakdown {
  const maxDowntime = context.maxDowntimeMinutes ?? DEFAULT_MAX_DOWNTIME_MINUTES;
  const downtimeGoodness = maxDowntime <= 0 ? (candidate.estimatedDowntimeMinutes <= 0 ? 1 : 0) : 1 - clamp01(candidate.estimatedDowntimeMinutes / maxDowntime);

  return {
    riskReduction: clamp01(candidate.estimatedRiskReduction),
    implementationCost: 1 - clamp01(candidate.estimatedCost),
    operationalImpact: 1 - clamp01(candidate.operationalImpact),
    estimatedDowntime: downtimeGoodness,
    confidence: clamp01(candidate.confidence),
    historicalEffectiveness: clamp01(candidate.historicalEffectiveness),
    policyCompliance: candidate.policyCompliant ? 1 : 0,
    businessPriority: clamp01(context.businessPriority),
    timeSensitivity: clamp01(context.timeSensitivity),
    tenantPreference: clamp01(context.preferences[candidate.decisionType] ?? NEUTRAL_TENANT_PREFERENCE)
  };
}

/**
 * Deterministic weighted sum of the factor breakdown, normalized by the
 * total configured weight (weights need not sum to 1 - see
 * @denarixx/decision-models' DecisionRankingWeights doc comment) and
 * scaled to an integer 0-100 score.
 */
export function scoreCandidate(candidate: RankingCandidate, context: RankingContext): { score: number; factors: RankingFactorBreakdown } {
  const factors = computeFactorBreakdown(candidate, context);
  const weights = context.weights;

  const totalWeight =
    weights.riskReduction +
    weights.implementationCost +
    weights.operationalImpact +
    weights.estimatedDowntime +
    weights.confidence +
    weights.historicalEffectiveness +
    weights.policyCompliance +
    weights.businessPriority +
    weights.timeSensitivity +
    weights.tenantPreference;

  if (totalWeight <= 0) {
    return { score: 0, factors };
  }

  const weightedSum =
    weights.riskReduction * factors.riskReduction +
    weights.implementationCost * factors.implementationCost +
    weights.operationalImpact * factors.operationalImpact +
    weights.estimatedDowntime * factors.estimatedDowntime +
    weights.confidence * factors.confidence +
    weights.historicalEffectiveness * factors.historicalEffectiveness +
    weights.policyCompliance * factors.policyCompliance +
    weights.businessPriority * factors.businessPriority +
    weights.timeSensitivity * factors.timeSensitivity +
    weights.tenantPreference * factors.tenantPreference;

  const normalized = weightedSum / totalWeight;
  const score = Math.round(clamp01(normalized) * 100);
  return { score, factors };
}
