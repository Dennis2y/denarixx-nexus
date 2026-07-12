import { describe, expect, it } from "vitest";
import { DEFAULT_RISK_SCORING_WEIGHTS, DEFAULT_RISK_LEVEL_THRESHOLDS, DEFAULT_CRITICALITY_MULTIPLIERS } from "@denarixx/risk-models";
import { computeRiskScore, scoreToRiskLevel, computeConfidence } from "../score.js";
import { timeDecayFactor, normalizeCount, clamp01 } from "../normalize.js";
import { normalizeSeverity } from "../severity.js";
import type { RiskScoringInputs } from "../inputs.js";

function baseInputs(overrides: Partial<RiskScoringInputs> = {}): RiskScoringInputs {
  return {
    severity: "info",
    frequencyCount: 0,
    recurrenceCount: 0,
    occurredAt: new Date("2026-07-11T10:00:00.000Z").toISOString(),
    now: new Date("2026-07-11T10:00:00.000Z").toISOString(),
    correlationGroupSize: 0,
    evidenceReliabilities: [],
    systemCriticality: "standard",
    criticalityMultipliers: DEFAULT_CRITICALITY_MULTIPLIERS,
    historicalOccurrenceCount: 0,
    activeIncidentOverlapCount: 0,
    ...overrides
  };
}

describe("computeRiskScore - determinism", () => {
  it("produces exactly the same score for exactly the same inputs, every time", () => {
    const inputs = baseInputs({ severity: "high", frequencyCount: 4, evidenceReliabilities: [0.8, 0.9] });
    const results = Array.from({ length: 5 }, () =>
      computeRiskScore(inputs, DEFAULT_RISK_SCORING_WEIGHTS, DEFAULT_RISK_LEVEL_THRESHOLDS)
    );
    const scores = new Set(results.map((r) => r.score));
    expect(scores.size).toBe(1);
  });

  it("never returns a score outside 0-100", () => {
    const low = computeRiskScore(baseInputs(), DEFAULT_RISK_SCORING_WEIGHTS, DEFAULT_RISK_LEVEL_THRESHOLDS);
    expect(low.score).toBeGreaterThanOrEqual(0);
    expect(low.score).toBeLessThanOrEqual(100);

    const high = computeRiskScore(
      baseInputs({
        severity: "critical",
        frequencyCount: 999,
        recurrenceCount: 999,
        correlationGroupSize: 999,
        evidenceReliabilities: [1, 1, 1],
        systemCriticality: "critical",
        historicalOccurrenceCount: 999,
        activeIncidentOverlapCount: 999
      }),
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    );
    expect(high.score).toBeLessThanOrEqual(100);
  });
});

describe("computeRiskScore - monotonicity of individual factors", () => {
  it("a higher severity alone never produces a lower score, all else equal", () => {
    const infoScore = computeRiskScore(baseInputs({ severity: "info" }), DEFAULT_RISK_SCORING_WEIGHTS, DEFAULT_RISK_LEVEL_THRESHOLDS).score;
    const criticalScore = computeRiskScore(
      baseInputs({ severity: "critical" }),
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    ).score;
    expect(criticalScore).toBeGreaterThan(infoScore);
  });

  it("more corroborating evidence (same average reliability, more items) raises confidence", () => {
    const oneItem = computeConfidence([0.8]);
    const threeItems = computeConfidence([0.8, 0.8, 0.8]);
    expect(threeItems).toBeGreaterThan(oneItem);
  });

  it("higher system criticality raises the score, all else equal", () => {
    const standard = computeRiskScore(
      baseInputs({ systemCriticality: "standard" }),
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    ).score;
    const critical = computeRiskScore(
      baseInputs({ systemCriticality: "critical" }),
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    ).score;
    expect(critical).toBeGreaterThan(standard);
  });

  it("an older event (further from `now`) scores lower on time decay than a fresh one, all else equal", () => {
    const fresh = computeRiskScore(
      baseInputs({ occurredAt: "2026-07-11T10:00:00.000Z", now: "2026-07-11T10:00:00.000Z" }),
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    );
    const stale = computeRiskScore(
      baseInputs({ occurredAt: "2026-07-11T10:00:00.000Z", now: "2026-07-12T10:00:00.000Z" }),
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    );
    expect(fresh.score).toBeGreaterThan(stale.score);
  });
});

describe("scoreToRiskLevel", () => {
  it("maps scores to levels per the configured thresholds", () => {
    expect(scoreToRiskLevel(0, DEFAULT_RISK_LEVEL_THRESHOLDS)).toBe("NONE");
    expect(scoreToRiskLevel(20, DEFAULT_RISK_LEVEL_THRESHOLDS)).toBe("LOW");
    expect(scoreToRiskLevel(40, DEFAULT_RISK_LEVEL_THRESHOLDS)).toBe("MEDIUM");
    expect(scoreToRiskLevel(65, DEFAULT_RISK_LEVEL_THRESHOLDS)).toBe("HIGH");
    expect(scoreToRiskLevel(85, DEFAULT_RISK_LEVEL_THRESHOLDS)).toBe("CRITICAL");
    expect(scoreToRiskLevel(100, DEFAULT_RISK_LEVEL_THRESHOLDS)).toBe("CRITICAL");
  });
});

describe("helper normalization functions", () => {
  it("normalizeSeverity spans 0 to 1 across the five severities", () => {
    expect(normalizeSeverity("info")).toBe(0);
    expect(normalizeSeverity("critical")).toBe(1);
  });

  it("normalizeCount clamps at 1 once count reaches the cap", () => {
    expect(normalizeCount(0, 10)).toBe(0);
    expect(normalizeCount(5, 10)).toBe(0.5);
    expect(normalizeCount(20, 10)).toBe(1);
  });

  it("timeDecayFactor is 1 at zero elapsed time and 0.5 at exactly one half-life", () => {
    expect(timeDecayFactor("2026-07-11T10:00:00.000Z", "2026-07-11T10:00:00.000Z", 60)).toBe(1);
    expect(timeDecayFactor("2026-07-11T10:00:00.000Z", "2026-07-11T11:00:00.000Z", 60)).toBeCloseTo(0.5, 5);
  });

  it("clamp01 clamps out-of-range and NaN values", () => {
    expect(clamp01(-5)).toBe(0);
    expect(clamp01(5)).toBe(1);
    expect(clamp01(NaN)).toBe(0);
  });
});

describe("computeRiskScore - factor trace", () => {
  it("reports one factor entry per named scoring weight, each with weight and contribution", () => {
    const result = computeRiskScore(baseInputs({ severity: "medium" }), DEFAULT_RISK_SCORING_WEIGHTS, DEFAULT_RISK_LEVEL_THRESHOLDS);
    const factorNames = result.factors.map((f) => f.factor).sort();
    expect(factorNames).toEqual(Object.keys(DEFAULT_RISK_SCORING_WEIGHTS).sort());
    for (const f of result.factors) {
      expect(f.contribution).toBeCloseTo(f.normalized * f.weight, 10);
    }
  });
});
