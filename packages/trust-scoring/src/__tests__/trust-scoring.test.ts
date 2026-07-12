import { describe, expect, it } from "vitest";
import { DEFAULT_TRUST_SCORING_WEIGHTS, DEFAULT_TRUST_LEVEL_THRESHOLDS } from "@denarixx/trust-models";
import type { TrustDimension, TrustFactor, TrustScoringWeights } from "@denarixx/trust-models";
import { computeTrustScore, scoreToTrustLevel } from "../index.js";
import type { TrustFactorSet } from "../index.js";

function buildFactor(dimension: TrustDimension, normalized: number, weights: TrustScoringWeights): TrustFactor {
  const weightKey = {
    evidence_quantity: "evidenceQuantity",
    source_reliability: "sourceReliability",
    agreement: "agreement",
    freshness: "freshness",
    conflict_penalty: "conflictPenalty"
  } as const;
  const weight = weights[weightKey[dimension]];
  return { dimension, rawValue: normalized, normalized, weight, contribution: normalized * weight, rationale: "test" };
}

function buildFactorSet(normalizedByDimension: Partial<Record<TrustDimension, number>>, weights: TrustScoringWeights): TrustFactorSet {
  return {
    evidenceQuantity: buildFactor("evidence_quantity", normalizedByDimension.evidence_quantity ?? 0, weights),
    sourceReliability: buildFactor("source_reliability", normalizedByDimension.source_reliability ?? 0, weights),
    agreement: buildFactor("agreement", normalizedByDimension.agreement ?? 0, weights),
    freshness: buildFactor("freshness", normalizedByDimension.freshness ?? 0, weights),
    conflictPenalty: buildFactor("conflict_penalty", normalizedByDimension.conflict_penalty ?? 0, weights)
  };
}

describe("computeTrustScore", () => {
  it("scores 1.0 (VERY_HIGH) when every positive factor is maxed and there is no conflict penalty", () => {
    const factors = buildFactorSet(
      { evidence_quantity: 1, source_reliability: 1, agreement: 1, freshness: 1, conflict_penalty: 0 },
      DEFAULT_TRUST_SCORING_WEIGHTS
    );
    const result = computeTrustScore(factors, DEFAULT_TRUST_LEVEL_THRESHOLDS);
    expect(result.score).toBeCloseTo(1);
    expect(result.level).toBe("VERY_HIGH");
  });

  it("scores 0 (VERY_LOW) when every positive factor is zero and the conflict penalty is maxed", () => {
    const factors = buildFactorSet(
      { evidence_quantity: 0, source_reliability: 0, agreement: 0, freshness: 0, conflict_penalty: 1 },
      DEFAULT_TRUST_SCORING_WEIGHTS
    );
    const result = computeTrustScore(factors, DEFAULT_TRUST_LEVEL_THRESHOLDS);
    expect(result.score).toBeCloseTo(0);
    expect(result.level).toBe("VERY_LOW");
  });

  it("a maxed conflict penalty always pulls the score down, holding positive factors fixed", () => {
    const noPenalty = computeTrustScore(
      buildFactorSet({ evidence_quantity: 1, source_reliability: 1, agreement: 1, freshness: 1, conflict_penalty: 0 }, DEFAULT_TRUST_SCORING_WEIGHTS),
      DEFAULT_TRUST_LEVEL_THRESHOLDS
    );
    const maxPenalty = computeTrustScore(
      buildFactorSet({ evidence_quantity: 1, source_reliability: 1, agreement: 1, freshness: 1, conflict_penalty: 1 }, DEFAULT_TRUST_SCORING_WEIGHTS),
      DEFAULT_TRUST_LEVEL_THRESHOLDS
    );
    expect(maxPenalty.score).toBeLessThan(noPenalty.score);
  });

  it("computes the documented mid-range case exactly", () => {
    const factors = buildFactorSet(
      { evidence_quantity: 0.5, source_reliability: 0.5, agreement: 0.5, freshness: 0.5, conflict_penalty: 0.5 },
      DEFAULT_TRUST_SCORING_WEIGHTS
    );
    const result = computeTrustScore(factors, DEFAULT_TRUST_LEVEL_THRESHOLDS);
    expect(result.score).toBeCloseTo(0.5);
    expect(result.level).toBe("MODERATE");
  });

  it("returns all five factors on the result, in a stable order", () => {
    const factors = buildFactorSet({}, DEFAULT_TRUST_SCORING_WEIGHTS);
    const result = computeTrustScore(factors, DEFAULT_TRUST_LEVEL_THRESHOLDS);
    expect(result.factors.map((f) => f.dimension)).toEqual([
      "evidence_quantity",
      "source_reliability",
      "agreement",
      "freshness",
      "conflict_penalty"
    ]);
  });

  it("is a pure function - same inputs always produce the same result", () => {
    const factors = buildFactorSet({ evidence_quantity: 0.7, agreement: 0.9 }, DEFAULT_TRUST_SCORING_WEIGHTS);
    const first = computeTrustScore(factors, DEFAULT_TRUST_LEVEL_THRESHOLDS);
    const second = computeTrustScore(factors, DEFAULT_TRUST_LEVEL_THRESHOLDS);
    expect(first).toEqual(second);
  });
});

describe("scoreToTrustLevel", () => {
  it("picks the highest level whose threshold the score meets or exceeds", () => {
    expect(scoreToTrustLevel(0, DEFAULT_TRUST_LEVEL_THRESHOLDS)).toBe("VERY_LOW");
    expect(scoreToTrustLevel(0.2, DEFAULT_TRUST_LEVEL_THRESHOLDS)).toBe("LOW");
    expect(scoreToTrustLevel(0.45, DEFAULT_TRUST_LEVEL_THRESHOLDS)).toBe("MODERATE");
    expect(scoreToTrustLevel(0.7, DEFAULT_TRUST_LEVEL_THRESHOLDS)).toBe("HIGH");
    expect(scoreToTrustLevel(0.88, DEFAULT_TRUST_LEVEL_THRESHOLDS)).toBe("VERY_HIGH");
    expect(scoreToTrustLevel(1, DEFAULT_TRUST_LEVEL_THRESHOLDS)).toBe("VERY_HIGH");
  });

  it("falls back to VERY_LOW just below the LOW threshold", () => {
    expect(scoreToTrustLevel(0.19, DEFAULT_TRUST_LEVEL_THRESHOLDS)).toBe("VERY_LOW");
  });
});
