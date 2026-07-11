import { describe, expect, it } from "vitest";
import {
  conditionNodeSchema,
  riskLevelSchema,
  riskCategorySchema,
  riskAssessmentSchema,
  riskRuleDefinitionSchema,
  DEFAULT_RISK_SCORING_WEIGHTS,
  DEFAULT_RISK_LEVEL_THRESHOLDS
} from "../index.js";

describe("riskLevelSchema", () => {
  it("accepts each of the five defined levels", () => {
    for (const level of ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"]) {
      expect(riskLevelSchema.safeParse(level).success).toBe(true);
    }
  });

  it("rejects an undefined level", () => {
    expect(riskLevelSchema.safeParse("EXTREME").success).toBe(false);
  });
});

describe("riskCategorySchema", () => {
  it("accepts a built-in category", () => {
    expect(riskCategorySchema.safeParse("Operational").success).toBe(true);
  });

  it("accepts an arbitrary custom tenant category", () => {
    expect(riskCategorySchema.safeParse("Acme-Specific-Category").success).toBe(true);
  });

  it("rejects an empty category", () => {
    expect(riskCategorySchema.safeParse("").success).toBe(false);
  });
});

describe("conditionNodeSchema", () => {
  it("accepts a nested AND/OR/NOT tree matching the spec's example rule", () => {
    const tree = {
      kind: "all",
      conditions: [
        { kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 },
        { kind: "fieldCompare", fact: "event.payload.pressure", op: "!=", value: "normal" },
        { kind: "fieldVariance", fact: "event.payload.sensorReading", op: "disagreesAcrossGroup", tolerance: 5, minSamples: 2 }
      ]
    };
    const result = conditionNodeSchema.safeParse(tree);
    expect(result.success).toBe(true);
  });

  it("accepts a NOT wrapping an ANY", () => {
    const tree = {
      kind: "not",
      condition: {
        kind: "any",
        conditions: [
          { kind: "severityAtLeast", severity: "critical" },
          { kind: "correlationSizeAtLeast", count: 3 }
        ]
      }
    };
    expect(conditionNodeSchema.safeParse(tree).success).toBe(true);
  });

  it("rejects a leaf with an unknown kind", () => {
    const result = conditionNodeSchema.safeParse({ kind: "madeUpKind", fact: "x" });
    expect(result.success).toBe(false);
  });

  it("rejects an 'all' node with zero conditions", () => {
    const result = conditionNodeSchema.safeParse({ kind: "all", conditions: [] });
    expect(result.success).toBe(false);
  });

  it("rejects a fieldCompare with an invalid operator", () => {
    const result = conditionNodeSchema.safeParse({ kind: "fieldCompare", fact: "event.severity", op: "~=", value: 1 });
    expect(result.success).toBe(false);
  });
});

describe("riskRuleDefinitionSchema", () => {
  it("accepts a complete, well-formed rule", () => {
    const rule = {
      id: "rule-1",
      tenantId: "tenant-1",
      name: "High temperature + pressure disagreement",
      description: "Flags operational risk when temperature and pressure sensors disagree",
      category: "Operational",
      riskType: "sensor-disagreement",
      baseRiskLevel: "HIGH",
      enabled: true,
      windowMinutes: 10,
      conditions: {
        kind: "all",
        conditions: [{ kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 }]
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    expect(riskRuleDefinitionSchema.safeParse(rule).success).toBe(true);
  });

  it("defaults windowMinutes to 10 when omitted", () => {
    const rule = {
      id: "rule-2",
      tenantId: "tenant-1",
      name: "x",
      description: "x",
      category: "Operational",
      riskType: "x",
      baseRiskLevel: "LOW",
      enabled: true,
      conditions: { kind: "fieldExists", fact: "event.correlationId", exists: true },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const result = riskRuleDefinitionSchema.parse(rule);
    expect(result.windowMinutes).toBe(10);
  });
});

describe("riskAssessmentSchema", () => {
  it("accepts a fully-populated assessment matching the Phase 4 field list", () => {
    const assessment = {
      riskId: "risk-1",
      tenantId: "tenant-1",
      systemId: "checkout-api",
      entityId: "order-42",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      riskType: "sensor-disagreement",
      category: "Operational",
      riskLevel: "HIGH",
      riskScore: 72,
      confidence: 0.8,
      status: "active",
      summary: "Temperature and pressure sensors disagree beyond tolerance.",
      recommendation: "Inspect sensor calibration on checkout-api within 1 hour.",
      supportingEvidence: [],
      contributingEvents: ["11111111-1111-1111-1111-111111111111"],
      reasoningTrace: [],
      affectedAssets: [],
      affectedSystems: ["checkout-api"],
      affectedEntities: ["order-42"],
      nextEvaluationTime: null
    };
    expect(riskAssessmentSchema.safeParse(assessment).success).toBe(true);
  });

  it("rejects a riskScore outside 0-100", () => {
    const assessment = {
      riskId: "risk-2",
      tenantId: "tenant-1",
      systemId: "checkout-api",
      entityId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      riskType: "x",
      category: "Operational",
      riskLevel: "LOW",
      riskScore: 150,
      confidence: 0.5,
      status: "active",
      summary: "x",
      recommendation: "x",
      supportingEvidence: [],
      contributingEvents: [],
      reasoningTrace: [],
      affectedAssets: [],
      affectedSystems: [],
      affectedEntities: [],
      nextEvaluationTime: null
    };
    expect(riskAssessmentSchema.safeParse(assessment).success).toBe(false);
  });
});

describe("default scoring config", () => {
  it("has non-decreasing level thresholds from NONE to CRITICAL", () => {
    const order: (keyof typeof DEFAULT_RISK_LEVEL_THRESHOLDS)[] = ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"];
    for (let i = 1; i < order.length; i++) {
      expect(DEFAULT_RISK_LEVEL_THRESHOLDS[order[i]!]).toBeGreaterThan(DEFAULT_RISK_LEVEL_THRESHOLDS[order[i - 1]!]);
    }
  });

  it("has a positive weight for every named scoring factor", () => {
    for (const weight of Object.values(DEFAULT_RISK_SCORING_WEIGHTS)) {
      expect(weight).toBeGreaterThan(0);
    }
  });
});
