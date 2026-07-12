import type { DecisionOption } from "@denarixx/decision-models";
import type { RankingCandidate } from "./candidate.js";
import type { RankingContext } from "./context.js";
import { scoreCandidate, type RankingFactorBreakdown } from "./score.js";

export interface RankedCandidate {
  candidate: RankingCandidate;
  rankScore: number;
  rank: number;
  isRecommended: boolean;
  factors: RankingFactorBreakdown;
}

/**
 * Ranks every candidate deterministically: sorted by rankScore
 * descending, ties broken first by higher estimatedRiskReduction, then
 * by decisionType in ascending alphabetical order - so the same input
 * array always produces the same output order, regardless of the array's
 * original insertion order. Rank 1 (the highest-scoring candidate) is
 * marked isRecommended; every other candidate becomes an alternative.
 *
 * Never returns fewer candidates than were given - filtering out
 * policy-blocked options is decision-engine's job (via
 * @denarixx/decision-policies), before candidates ever reach this
 * function. rankCandidates always requires at least 2 candidates, since
 * the Phase 5 spec requires the option generator to never produce only
 * one option.
 */
export function rankCandidates(candidates: RankingCandidate[], context: RankingContext): RankedCandidate[] {
  if (candidates.length < 2) {
    throw new Error(
      `rankCandidates requires at least 2 candidate options (received ${candidates.length}) - the option generator must never produce only one option.`
    );
  }

  const scored = candidates.map((candidate) => {
    const { score, factors } = scoreCandidate(candidate, context);
    return { candidate, rankScore: score, factors };
  });

  scored.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    if (b.candidate.estimatedRiskReduction !== a.candidate.estimatedRiskReduction) {
      return b.candidate.estimatedRiskReduction - a.candidate.estimatedRiskReduction;
    }
    return a.candidate.decisionType.localeCompare(b.candidate.decisionType);
  });

  return scored.map((entry, index) => ({
    candidate: entry.candidate,
    rankScore: entry.rankScore,
    rank: index + 1,
    isRecommended: index === 0,
    factors: entry.factors
  }));
}

/** Maps one RankedCandidate to the persisted/public DecisionOption shape (@denarixx/decision-models). */
export function toDecisionOption(ranked: RankedCandidate): DecisionOption {
  return {
    decisionType: ranked.candidate.decisionType,
    description: ranked.candidate.description,
    pros: ranked.candidate.pros,
    cons: ranked.candidate.cons,
    estimatedImpact: describeImpact(ranked.candidate),
    estimatedCost: ranked.candidate.estimatedCost,
    estimatedBenefit: ranked.candidate.estimatedBenefit,
    estimatedRiskReduction: ranked.candidate.estimatedRiskReduction,
    policyCompliant: ranked.candidate.policyCompliant,
    requiredApprovals: ranked.candidate.requiredApprovals,
    rankScore: ranked.rankScore,
    rank: ranked.rank,
    isRecommended: ranked.isRecommended
  };
}

/** Deterministic, template-based description - never a fabricated/free-text estimate. */
function describeImpact(candidate: RankingCandidate): string {
  const downtime =
    candidate.estimatedDowntimeMinutes > 0
      ? `an estimated ${candidate.estimatedDowntimeMinutes} minute(s) of downtime`
      : "no expected downtime";
  const riskReductionPct = Math.round(candidate.estimatedRiskReduction * 100);
  return `${candidate.decisionType}: approximately ${riskReductionPct}% estimated risk reduction, with ${downtime}.`;
}
