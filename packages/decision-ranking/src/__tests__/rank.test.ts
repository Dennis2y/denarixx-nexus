import { describe, expect, it } from "vitest";
import { DEFAULT_DECISION_RANKING_WEIGHTS } from "@denarixx/decision-models";
import type { RankingCandidate } from "../candidate.js";
import type { RankingContext } from "../context.js";
import { computeFactorBreakdown, scoreCandidate } from "../score.js";
import { rankCandidates, toDecisionOption } from "../rank.js";
import { DECISION_TYPE_PROFILES, DEFAULT_DECISION_TYPE_PROFILE, getDecisionTypeProfile } from "../profile.js";

function buildCandidate(overrides: Partial<RankingCandidate> = {}): RankingCandidate {
  return {
    decisionType: "Restart",
    description: "Restart the affected service",
    pros: ["Fast"],
    cons: ["Brief downtime"],
    estimatedCost: 0.25,
    estimatedBenefit: 0.7,
    estimatedRiskReduction: 0.6,
    operationalImpact: 0.35,
    estimatedDowntimeMinutes: 5,
    confidence: 0.75,
    historicalEffectiveness: 0.5,
    policyCompliant: true,
    requiredApprovals: [],
    ...overrides
  };
}

function buildContext(overrides: Partial<RankingContext> = {}): RankingContext {
  return {
    weights: DEFAULT_DECISION_RANKING_WEIGHTS,
    preferences: {},
    businessPriority: 0.5,
    timeSensitivity: 0.5,
    ...overrides
  };
}

describe("getDecisionTypeProfile", () => {
  it("returns the exact profile for every one of the 14 built-in decision types", () => {
    for (const decisionType of Object.keys(DECISION_TYPE_PROFILES)) {
      expect(getDecisionTypeProfile(decisionType)).toBe(DECISION_TYPE_PROFILES[decisionType]);
    }
  });

  it("falls back to DEFAULT_DECISION_TYPE_PROFILE for an unrecognized tenant-custom decision type", () => {
    expect(getDecisionTypeProfile("SomeTenantSpecificAction")).toBe(DEFAULT_DECISION_TYPE_PROFILE);
  });
});

describe("computeFactorBreakdown", () => {
  it("inverts cost and operational impact into goodness (lower cost/impact => higher goodness)", () => {
    const factors = computeFactorBreakdown(buildCandidate({ estimatedCost: 0.2, operationalImpact: 0.1 }), buildContext());
    expect(factors.implementationCost).toBeCloseTo(0.8);
    expect(factors.operationalImpact).toBeCloseTo(0.9);
  });

  it("normalizes downtime against maxDowntimeMinutes, clamped to [0,1] goodness", () => {
    const context = buildContext({ maxDowntimeMinutes: 100 });
    expect(computeFactorBreakdown(buildCandidate({ estimatedDowntimeMinutes: 0 }), context).estimatedDowntime).toBeCloseTo(1);
    expect(computeFactorBreakdown(buildCandidate({ estimatedDowntimeMinutes: 50 }), context).estimatedDowntime).toBeCloseTo(0.5);
    expect(computeFactorBreakdown(buildCandidate({ estimatedDowntimeMinutes: 500 }), context).estimatedDowntime).toBeCloseTo(0);
  });

  it("falls back to the neutral tenant preference (0.5) when no preference entry exists for the decisionType", () => {
    const factors = computeFactorBreakdown(buildCandidate({ decisionType: "Restart" }), buildContext({ preferences: {} }));
    expect(factors.tenantPreference).toBeCloseTo(0.5);
  });

  it("uses the configured tenant preference when present", () => {
    const factors = computeFactorBreakdown(
      buildCandidate({ decisionType: "Restart" }),
      buildContext({ preferences: { Restart: 0.9 } })
    );
    expect(factors.tenantPreference).toBeCloseTo(0.9);
  });

  it("maps policyCompliant to a binary 0/1 factor", () => {
    expect(computeFactorBreakdown(buildCandidate({ policyCompliant: true }), buildContext()).policyCompliance).toBe(1);
    expect(computeFactorBreakdown(buildCandidate({ policyCompliant: false }), buildContext()).policyCompliance).toBe(0);
  });
});

describe("scoreCandidate", () => {
  it("is deterministic - identical inputs always produce identical scores", () => {
    const candidate = buildCandidate();
    const context = buildContext();
    const first = scoreCandidate(candidate, context);
    const second = scoreCandidate(candidate, context);
    expect(first.score).toBe(second.score);
  });

  it("a maximally-good candidate scores 100 and a maximally-bad one scores 0", () => {
    const best = scoreCandidate(
      buildCandidate({
        estimatedCost: 0,
        estimatedRiskReduction: 1,
        operationalImpact: 0,
        estimatedDowntimeMinutes: 0,
        confidence: 1,
        historicalEffectiveness: 1,
        policyCompliant: true
      }),
      buildContext({ businessPriority: 1, timeSensitivity: 1, preferences: { Restart: 1 } })
    );
    expect(best.score).toBe(100);

    const worst = scoreCandidate(
      buildCandidate({
        estimatedCost: 1,
        estimatedRiskReduction: 0,
        operationalImpact: 1,
        estimatedDowntimeMinutes: 10_000,
        confidence: 0,
        historicalEffectiveness: 0,
        policyCompliant: false
      }),
      buildContext({ businessPriority: 0, timeSensitivity: 0, preferences: { Restart: 0 } })
    );
    expect(worst.score).toBe(0);
  });

  it("a higher risk-reduction, lower-cost candidate outscores a lower-risk-reduction, higher-cost one, all else equal", () => {
    const good = scoreCandidate(buildCandidate({ estimatedRiskReduction: 0.9, estimatedCost: 0.1 }), buildContext());
    const bad = scoreCandidate(buildCandidate({ estimatedRiskReduction: 0.2, estimatedCost: 0.9 }), buildContext());
    expect(good.score).toBeGreaterThan(bad.score);
  });
});

describe("rankCandidates", () => {
  it("throws if fewer than 2 candidates are given - the option generator must never produce only one option", () => {
    expect(() => rankCandidates([buildCandidate()], buildContext())).toThrow();
    expect(() => rankCandidates([], buildContext())).toThrow();
  });

  it("sorts by rankScore descending and marks exactly the top candidate as recommended", () => {
    const monitor = buildCandidate({ decisionType: "Monitor", ...DECISION_TYPE_PROFILES.Monitor! });
    const shutdown = buildCandidate({ decisionType: "Shutdown", ...DECISION_TYPE_PROFILES.Shutdown!, confidence: 0.7, historicalEffectiveness: 0.5 });
    const restart = buildCandidate({ decisionType: "Restart", ...DECISION_TYPE_PROFILES.Restart!, confidence: 0.75, historicalEffectiveness: 0.5 });

    const ranked = rankCandidates([monitor, shutdown, restart], buildContext());

    expect(ranked).toHaveLength(3);
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[0]!.isRecommended).toBe(true);
    expect(ranked[1]!.isRecommended).toBe(false);
    expect(ranked[2]!.isRecommended).toBe(false);

    // scores are non-increasing across ranks
    expect(ranked[0]!.rankScore).toBeGreaterThanOrEqual(ranked[1]!.rankScore);
    expect(ranked[1]!.rankScore).toBeGreaterThanOrEqual(ranked[2]!.rankScore);
  });

  it("breaks exact score ties deterministically by estimatedRiskReduction, then decisionType", () => {
    const a = buildCandidate({ decisionType: "Zebra", estimatedRiskReduction: 0.5 });
    const b = buildCandidate({ decisionType: "Alpha", estimatedRiskReduction: 0.5 });
    const ranked = rankCandidates([a, b], buildContext());
    // identical scores and identical estimatedRiskReduction => alphabetical tie-break
    expect(ranked[0]!.candidate.decisionType).toBe("Alpha");
    expect(ranked[1]!.candidate.decisionType).toBe("Zebra");
  });

  it("produces the same ranking regardless of input array order (determinism)", () => {
    const monitor = buildCandidate({ decisionType: "Monitor", ...DECISION_TYPE_PROFILES.Monitor! });
    const shutdown = buildCandidate({ decisionType: "Shutdown", ...DECISION_TYPE_PROFILES.Shutdown! });
    const restart = buildCandidate({ decisionType: "Restart", ...DECISION_TYPE_PROFILES.Restart! });

    const context = buildContext();
    const order1 = rankCandidates([monitor, shutdown, restart], context).map((r) => r.candidate.decisionType);
    const order2 = rankCandidates([restart, monitor, shutdown], context).map((r) => r.candidate.decisionType);
    const order3 = rankCandidates([shutdown, restart, monitor], context).map((r) => r.candidate.decisionType);

    expect(order2).toEqual(order1);
    expect(order3).toEqual(order1);
  });
});

describe("toDecisionOption", () => {
  it("maps a RankedCandidate to a schema-valid DecisionOption with a deterministic, template-based estimatedImpact string", () => {
    const ranked = rankCandidates([buildCandidate({ decisionType: "Restart" }), buildCandidate({ decisionType: "Monitor", ...DECISION_TYPE_PROFILES.Monitor! })], buildContext())[0]!;
    const option = toDecisionOption(ranked);
    expect(option.decisionType).toBe(ranked.candidate.decisionType);
    expect(option.rank).toBe(ranked.rank);
    expect(option.isRecommended).toBe(ranked.isRecommended);
    expect(option.estimatedImpact).toContain(ranked.candidate.decisionType);
    expect(option.estimatedImpact).toMatch(/%/);
  });
});
