import { describe, expect, it } from "vitest";
import {
  decisionTypeSchema,
  decisionPrioritySchema,
  decisionStatusSchema,
  policyConditionNodeSchema,
  decisionPolicyDefinitionSchema,
  decisionOptionSchema,
  tradeOffAnalysisSchema,
  decisionAssessmentSchema,
  DEFAULT_DECISION_RANKING_WEIGHTS,
  decisionRankingWeightsSchema
} from "../index.js";

describe("decisionTypeSchema", () => {
  it("accepts a built-in decision type", () => {
    expect(decisionTypeSchema.safeParse("Restart").success).toBe(true);
  });

  it("accepts an arbitrary tenant custom action", () => {
    expect(decisionTypeSchema.safeParse("Acme-Custom-Flush-Cache").success).toBe(true);
  });

  it("rejects an empty decision type", () => {
    expect(decisionTypeSchema.safeParse("").success).toBe(false);
  });
});

describe("decisionPrioritySchema", () => {
  it("accepts each of the five defined priorities", () => {
    for (const priority of ["LOW", "MEDIUM", "HIGH", "URGENT", "CRITICAL"]) {
      expect(decisionPrioritySchema.safeParse(priority).success).toBe(true);
    }
  });

  it("rejects an undefined priority", () => {
    expect(decisionPrioritySchema.safeParse("EXTREME").success).toBe(false);
  });
});

describe("decisionStatusSchema", () => {
  it("accepts every defined lifecycle status", () => {
    for (const status of ["proposed", "pending_approval", "approved", "rejected", "executed", "superseded"]) {
      expect(decisionStatusSchema.safeParse(status).success).toBe(true);
    }
  });
});

describe("policyConditionNodeSchema", () => {
  it("accepts a nested AND/OR tree combining risk level, maintenance window, and time-of-day facts", () => {
    const tree = {
      kind: "all",
      conditions: [
        { kind: "riskLevelAtLeast", level: "HIGH" },
        { kind: "not", condition: { kind: "inMaintenanceWindow", inWindow: true } },
        {
          kind: "any",
          conditions: [
            { kind: "timeOfDayBetween", startHourUtc: 9, endHourUtc: 17 },
            { kind: "dayOfWeekIn", days: [1, 2, 3, 4, 5] }
          ]
        }
      ]
    };
    expect(policyConditionNodeSchema.safeParse(tree).success).toBe(true);
  });

  it("rejects a leaf with an unknown kind", () => {
    expect(policyConditionNodeSchema.safeParse({ kind: "madeUpKind" }).success).toBe(false);
  });

  it("rejects a dayOfWeekIn with an out-of-range day", () => {
    expect(policyConditionNodeSchema.safeParse({ kind: "dayOfWeekIn", days: [7] }).success).toBe(false);
  });

  it("rejects an 'any' node with zero conditions", () => {
    expect(policyConditionNodeSchema.safeParse({ kind: "any", conditions: [] }).success).toBe(false);
  });
});

describe("decisionPolicyDefinitionSchema", () => {
  it("accepts a full require_approval policy with effectParams", () => {
    const policy = {
      id: "policy-1",
      tenantId: "tenant-1",
      name: "Require operator approval for shutdown during business hours",
      description: "Shutdown actions on critical systems need a human sign-off on weekdays.",
      policyType: "approval",
      conditions: { kind: "riskLevelAtLeast", level: "HIGH" },
      effect: "require_approval",
      effectParams: { approval: { role: "operator", reason: "High-risk shutdown requires sign-off" } },
      enabled: true,
      priority: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    expect(decisionPolicyDefinitionSchema.safeParse(policy).success).toBe(true);
  });

  it("rejects an unknown effect", () => {
    const policy = {
      id: "policy-1",
      tenantId: "tenant-1",
      name: "x",
      description: "x",
      policyType: "approval",
      conditions: { kind: "fieldExists", fact: "risk.category", exists: true },
      effect: "explode",
      effectParams: null,
      enabled: true,
      priority: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    expect(decisionPolicyDefinitionSchema.safeParse(policy).success).toBe(false);
  });
});

function validOption(overrides: Record<string, unknown> = {}) {
  return {
    decisionType: "Restart",
    description: "Restart the affected service",
    pros: ["Fast", "Low cost"],
    cons: ["Brief downtime"],
    estimatedImpact: "Restores service, ~2 min downtime",
    estimatedCost: 0.1,
    estimatedBenefit: 0.6,
    estimatedRiskReduction: 0.5,
    policyCompliant: true,
    requiredApprovals: [],
    rankScore: 70,
    rank: 1,
    isRecommended: true,
    ...overrides
  };
}

describe("decisionOptionSchema", () => {
  it("accepts a well-formed option", () => {
    expect(decisionOptionSchema.safeParse(validOption()).success).toBe(true);
  });

  it("rejects an estimatedCost outside [0, 1]", () => {
    expect(decisionOptionSchema.safeParse(validOption({ estimatedCost: 1.5 })).success).toBe(false);
  });

  it("rejects a non-integer rank", () => {
    expect(decisionOptionSchema.safeParse(validOption({ rank: 1.5 })).success).toBe(false);
  });
});

describe("tradeOffAnalysisSchema", () => {
  it("accepts the spec's own worked example (Restart / Shutdown / Continue Monitoring, each with pros and cons)", () => {
    const analysis = [
      { decisionType: "Restart", pros: ["Fast recovery"], cons: ["Temporary downtime"] },
      { decisionType: "Shutdown", pros: ["Eliminates risk immediately"], cons: ["Full service outage"] },
      { decisionType: "Monitor", pros: ["No disruption"], cons: ["Risk persists"] }
    ];
    expect(tradeOffAnalysisSchema.safeParse(analysis).success).toBe(true);
  });
});

describe("decisionAssessmentSchema", () => {
  it("accepts a fully-formed assessment matching the exact Phase 5 output field list", () => {
    const assessment = {
      decisionId: "decision-1",
      tenantId: "tenant-1",
      systemId: "reactor-control",
      entityId: null,
      riskAssessmentId: "risk-1",
      decisionType: "Restart",
      decisionStatus: "proposed",
      decisionScore: 72,
      confidence: 0.65,
      priority: "HIGH",
      recommendedAction: validOption(),
      alternativeActions: [validOption({ decisionType: "Monitor", rank: 2, isRecommended: false, rankScore: 40 })],
      reasoningTrace: [{ step: 0, kind: "risk_assessment_reviewed", description: "Reviewed risk-1" }],
      supportingEvidence: [{ kind: "riskAssessment", refId: "risk-1", description: "Source risk assessment", weight: 1 }],
      tradeOffAnalysis: [{ decisionType: "Restart", pros: ["Fast"], cons: ["Downtime"] }],
      estimatedImpact: "Restores service, ~2 min downtime",
      estimatedCost: 0.1,
      estimatedBenefit: 0.6,
      estimatedRiskReduction: 0.5,
      requiredApprovals: [],
      rollbackStrategy: "If the restart does not resolve the condition, escalate to Investigate.",
      executionConstraints: {
        requiresMaintenanceWindow: false,
        prerequisiteActions: [],
        estimatedDurationMinutes: 2,
        notes: ""
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    expect(decisionAssessmentSchema.safeParse(assessment).success).toBe(true);
  });

  it("rejects an assessment missing a required field (riskAssessmentId)", () => {
    const assessment = {
      decisionId: "decision-1",
      tenantId: "tenant-1",
      systemId: "reactor-control",
      entityId: null,
      decisionType: "Restart",
      decisionStatus: "proposed",
      decisionScore: 72,
      confidence: 0.65,
      priority: "HIGH",
      recommendedAction: validOption(),
      alternativeActions: [],
      reasoningTrace: [],
      supportingEvidence: [],
      tradeOffAnalysis: [],
      estimatedImpact: "x",
      estimatedCost: 0.1,
      estimatedBenefit: 0.6,
      estimatedRiskReduction: 0.5,
      requiredApprovals: [],
      rollbackStrategy: "x",
      executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: null, notes: "" },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    expect(decisionAssessmentSchema.safeParse(assessment).success).toBe(false);
  });
});

describe("default ranking config sanity", () => {
  it("has all-positive weights parsable by decisionRankingWeightsSchema", () => {
    expect(decisionRankingWeightsSchema.safeParse(DEFAULT_DECISION_RANKING_WEIGHTS).success).toBe(true);
    for (const weight of Object.values(DEFAULT_DECISION_RANKING_WEIGHTS)) {
      expect(weight).toBeGreaterThan(0);
    }
  });
});
