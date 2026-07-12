import { describe, expect, it } from "vitest";
import { DEFAULT_TRUST_SCORING_WEIGHTS } from "@denarixx/trust-models";
import type { EvidenceLink, RuleMatch, PolicyMatch } from "@denarixx/explanation-models";
import {
  detectEvidenceContradictions,
  detectMissingEvidence,
  detectStaleEvidence,
  detectSourceDisagreement,
  detectUnresolvedLimitations,
  detectConflicts,
  computeAgreementFactor,
  computeFreshnessFactor,
  computeConflictPenaltyFactor,
  assessConflicts,
  timeDecayFactor
} from "../index.js";

const NOW = "2026-01-01T00:00:00.000Z";

function buildEvidenceLink(id: string, capturedAt: string): EvidenceLink {
  return { id, sourceType: "event", sourceId: id, description: `evidence ${id}`, value: null, capturedAt };
}

function buildRuleMatch(overrides: Partial<RuleMatch>): RuleMatch {
  return {
    ruleId: "rule-1",
    ruleName: "Rule 1",
    riskType: "sensor-disagreement",
    category: "Operational",
    matched: true,
    conditionSummary: "cond",
    ...overrides
  };
}

function buildPolicyMatch(overrides: Partial<PolicyMatch>): PolicyMatch {
  return {
    policyId: "policy-1",
    policyName: "Policy 1",
    effect: "require_approval",
    matched: true,
    blocked: false,
    requiredApprovalRoles: [],
    ...overrides
  };
}

describe("detectEvidenceContradictions", () => {
  it("flags a riskType with both matched and unmatched rules", () => {
    const conflicts = detectEvidenceContradictions(
      [buildRuleMatch({ matched: true, ruleId: "r1" }), buildRuleMatch({ matched: false, ruleId: "r2" })],
      NOW
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.type).toBe("evidence_contradiction");
  });

  it("does not flag a riskType where all rules agree", () => {
    const conflicts = detectEvidenceContradictions(
      [buildRuleMatch({ matched: true, ruleId: "r1" }), buildRuleMatch({ matched: true, ruleId: "r2" })],
      NOW
    );
    expect(conflicts).toHaveLength(0);
  });
});

describe("detectMissingEvidence", () => {
  it("flags zero evidence links", () => {
    expect(detectMissingEvidence([], NOW)).toHaveLength(1);
  });

  it("does not flag when at least one evidence link exists", () => {
    expect(detectMissingEvidence([buildEvidenceLink("a", NOW)], NOW)).toHaveLength(0);
  });
});

describe("detectStaleEvidence", () => {
  it("flags an evidence link far older than the half-life", () => {
    const old = new Date(new Date(NOW).getTime() - 10 * 240 * 60_000).toISOString();
    const conflicts = detectStaleEvidence([buildEvidenceLink("a", old)], NOW, 240);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.type).toBe("stale_evidence");
  });

  it("does not flag a fresh evidence link", () => {
    expect(detectStaleEvidence([buildEvidenceLink("a", NOW)], NOW, 240)).toHaveLength(0);
  });
});

describe("detectSourceDisagreement", () => {
  it("flags when matched policies disagree on blocking", () => {
    const conflicts = detectSourceDisagreement(
      [buildPolicyMatch({ blocked: true }), buildPolicyMatch({ blocked: false, policyId: "policy-2" })],
      NOW
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.type).toBe("source_disagreement");
  });

  it("does not flag when all matched policies agree", () => {
    expect(detectSourceDisagreement([buildPolicyMatch({ blocked: false })], NOW)).toHaveLength(0);
  });
});

describe("detectUnresolvedLimitations", () => {
  it("produces one conflict per limitation, preserving order", () => {
    const conflicts = detectUnresolvedLimitations(["gap one", "gap two"], NOW);
    expect(conflicts).toHaveLength(2);
    expect(conflicts.map((c) => c.description)).toEqual(["gap one", "gap two"]);
  });
});

describe("detectConflicts", () => {
  it("combines every detector deterministically", () => {
    const inputs = {
      evidenceLinks: [],
      limitations: ["a gap"],
      ruleMatches: [],
      policyMatches: [],
      now: NOW,
      freshnessHalfLifeMinutes: 240
    };
    const first = detectConflicts(inputs);
    const second = detectConflicts(inputs);
    expect(first).toEqual(second);
    // missing_evidence (empty evidence) + unresolved_limitation (1 entry)
    expect(first).toHaveLength(2);
  });
});

describe("computeAgreementFactor", () => {
  it("is vacuously 1 with no rule/policy matches", () => {
    const factor = computeAgreementFactor([], [], [], DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(factor.normalized).toBe(1);
  });

  it("decreases when disagreement conflicts are present relative to total matches", () => {
    const conflicts = detectEvidenceContradictions(
      [buildRuleMatch({ matched: true, ruleId: "r1" }), buildRuleMatch({ matched: false, ruleId: "r2" })],
      NOW
    );
    const factor = computeAgreementFactor(
      conflicts,
      [buildRuleMatch({ matched: true, ruleId: "r1" }), buildRuleMatch({ matched: false, ruleId: "r2" })],
      [],
      DEFAULT_TRUST_SCORING_WEIGHTS
    );
    expect(factor.normalized).toBeLessThan(1);
  });
});

describe("computeFreshnessFactor", () => {
  it("scores 0 with no evidence", () => {
    const factor = computeFreshnessFactor([], NOW, 240, DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(factor.normalized).toBe(0);
  });

  it("scores close to 1 for evidence captured at exactly now", () => {
    const factor = computeFreshnessFactor([buildEvidenceLink("a", NOW)], NOW, 240, DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(factor.normalized).toBeCloseTo(1);
  });

  it("matches timeDecayFactor's own half-life shape", () => {
    const halfLifeAgo = new Date(new Date(NOW).getTime() - 240 * 60_000).toISOString();
    expect(timeDecayFactor(halfLifeAgo, NOW, 240)).toBeCloseTo(0.5);
  });
});

describe("computeConflictPenaltyFactor", () => {
  it("scores 0 with no conflicts", () => {
    expect(computeConflictPenaltyFactor([], DEFAULT_TRUST_SCORING_WEIGHTS).normalized).toBe(0);
  });

  it("sums severity weights and caps at 1", () => {
    const conflicts = Array.from({ length: 10 }, (_, i) => ({
      id: `c${i}`,
      type: "unresolved_limitation" as const,
      severity: "major" as const,
      description: "d",
      sourceIds: [],
      detectedAt: NOW
    }));
    expect(computeConflictPenaltyFactor(conflicts, DEFAULT_TRUST_SCORING_WEIGHTS).normalized).toBe(1);
  });
});

describe("assessConflicts", () => {
  it("is a pure function - same inputs always produce the same result", () => {
    const inputs = {
      evidenceLinks: [buildEvidenceLink("a", NOW)],
      limitations: [],
      ruleMatches: [buildRuleMatch({})],
      policyMatches: [],
      now: NOW,
      freshnessHalfLifeMinutes: 240
    };
    const first = assessConflicts(inputs, DEFAULT_TRUST_SCORING_WEIGHTS);
    const second = assessConflicts(inputs, DEFAULT_TRUST_SCORING_WEIGHTS);
    expect(first).toEqual(second);
  });
});
