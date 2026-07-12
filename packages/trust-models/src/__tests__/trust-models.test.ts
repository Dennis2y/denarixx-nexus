import { describe, expect, it } from "vitest";
import {
  trustAssessmentSchema,
  trustFactorSchema,
  trustConflictSchema,
  trustScoringWeightsSchema,
  trustLevelThresholdsSchema,
  trustTenantConfigSchema,
  TRUST_SUBJECT_TYPES,
  TRUST_LEVELS,
  TRUST_DIMENSIONS,
  TRUST_CONFLICT_TYPES,
  TRUST_CONFLICT_SEVERITIES,
  DEFAULT_TRUST_SCORING_WEIGHTS,
  DEFAULT_TRUST_LEVEL_THRESHOLDS,
  DEFAULT_TRUST_TENANT_CONFIG,
  SOURCE_RELIABILITY_PROFILE
} from "../index.js";

function buildValidFactor() {
  return {
    dimension: "evidence_quantity" as const,
    rawValue: 3,
    normalized: 0.6,
    weight: 0.2,
    contribution: 0.12,
    rationale: "3 evidence links observed"
  };
}

function buildValidConflict() {
  return {
    id: "conflict-1",
    type: "missing_evidence" as const,
    severity: "moderate" as const,
    description: "No correlation group evidence despite a correlated risk",
    sourceIds: ["risk-assessment:risk-1"],
    detectedAt: new Date().toISOString()
  };
}

function buildValidAssessment() {
  return {
    trustId: "trust-1",
    tenantId: "tenant-1",
    subjectType: "risk_assessment" as const,
    riskAssessmentId: "risk-1",
    decisionAssessmentId: null,
    systemId: "system-1",
    entityId: null,
    generatedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    trustScore: 0.72,
    trustLevel: "HIGH" as const,
    factors: [buildValidFactor()],
    conflicts: [buildValidConflict()],
    evidenceQuantity: 3,
    evidenceQualityScore: 0.8,
    sourceReliabilityScore: 0.85,
    agreementScore: 0.9,
    freshnessScore: 0.7,
    conflictPenalty: 0.1,
    summary: "Trust summary text",
    limitations: [],
    generatorVersion: "1.0.0"
  };
}

describe("trust-models package boundary", () => {
  it("exposes exactly the two trust subject types, matching explanation-models' subject types", () => {
    expect(TRUST_SUBJECT_TYPES).toEqual(["risk_assessment", "decision_assessment"]);
  });

  it("exposes exactly five trust levels", () => {
    expect(TRUST_LEVELS).toEqual(["VERY_LOW", "LOW", "MODERATE", "HIGH", "VERY_HIGH"]);
  });

  it("exposes exactly the five trust dimensions the Phase 7 spec names", () => {
    expect(TRUST_DIMENSIONS).toEqual(["evidence_quantity", "source_reliability", "agreement", "freshness", "conflict_penalty"]);
  });

  it("exposes exactly five trust conflict types", () => {
    expect(TRUST_CONFLICT_TYPES).toHaveLength(5);
  });

  it("exposes exactly three trust conflict severities", () => {
    expect(TRUST_CONFLICT_SEVERITIES).toEqual(["minor", "moderate", "major"]);
  });

  it("has a source reliability profile entry for every evidence source type", () => {
    expect(Object.keys(SOURCE_RELIABILITY_PROFILE)).toHaveLength(7);
    for (const value of Object.values(SOURCE_RELIABILITY_PROFILE)) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});

describe("trustFactorSchema", () => {
  it("parses a valid factor", () => {
    expect(trustFactorSchema.safeParse(buildValidFactor()).success).toBe(true);
  });

  it("rejects a factor with a normalized value outside 0-1", () => {
    const factor = { ...buildValidFactor(), normalized: 1.5 };
    expect(trustFactorSchema.safeParse(factor).success).toBe(false);
  });
});

describe("trustConflictSchema", () => {
  it("parses a valid conflict", () => {
    expect(trustConflictSchema.safeParse(buildValidConflict()).success).toBe(true);
  });

  it("rejects an unknown conflict type", () => {
    const conflict = { ...buildValidConflict(), type: "not_a_real_type" };
    expect(trustConflictSchema.safeParse(conflict).success).toBe(false);
  });
});

describe("trustAssessmentSchema", () => {
  it("parses a fully-populated, valid assessment", () => {
    const result = trustAssessmentSchema.safeParse(buildValidAssessment());
    expect(result.success).toBe(true);
  });

  it("rejects an assessment with a trust score outside 0-1", () => {
    const assessment = { ...buildValidAssessment(), trustScore: 1.2 };
    expect(trustAssessmentSchema.safeParse(assessment).success).toBe(false);
  });

  it("rejects an assessment missing a required field", () => {
    const assessment = buildValidAssessment() as Record<string, unknown>;
    delete assessment.summary;
    expect(trustAssessmentSchema.safeParse(assessment).success).toBe(false);
  });
});

describe("scoring config defaults", () => {
  it("default weights parse and are all non-negative", () => {
    expect(trustScoringWeightsSchema.safeParse(DEFAULT_TRUST_SCORING_WEIGHTS).success).toBe(true);
  });

  it("default level thresholds parse and are non-decreasing from VERY_LOW to VERY_HIGH", () => {
    expect(trustLevelThresholdsSchema.safeParse(DEFAULT_TRUST_LEVEL_THRESHOLDS).success).toBe(true);
    const order = TRUST_LEVELS.map((level) => DEFAULT_TRUST_LEVEL_THRESHOLDS[level]);
    for (let i = 1; i < order.length; i++) {
      expect(order[i]!).toBeGreaterThanOrEqual(order[i - 1]!);
    }
  });

  it("default tenant config (with a tenantId) parses", () => {
    const config = { tenantId: "tenant-1", ...DEFAULT_TRUST_TENANT_CONFIG };
    expect(trustTenantConfigSchema.safeParse(config).success).toBe(true);
  });
});
