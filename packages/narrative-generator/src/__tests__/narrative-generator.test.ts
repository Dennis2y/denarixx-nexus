import { describe, expect, it } from "vitest";
import type { RiskAssessment } from "@denarixx/risk-models";
import type { DecisionAssessment } from "@denarixx/decision-models";
import type { NarrativeInput } from "../index.js";
import {
  generateNarratives,
  buildExecutiveNarrative,
  buildTechnicalNarrative,
  buildOperatorNarrative,
  buildAuditorNarrative,
  buildDeveloperSummaryNarrative
} from "../index.js";

const NOW = "2026-07-12T00:00:00.000Z";

function buildRisk(overrides: Partial<RiskAssessment> = {}): RiskAssessment {
  return {
    riskId: "risk-1",
    tenantId: "tenant-1",
    systemId: "system-1",
    entityId: null,
    createdAt: NOW,
    updatedAt: NOW,
    riskType: "cpu-spike",
    category: "Operational",
    riskLevel: "HIGH",
    riskScore: 82,
    confidence: 0.9,
    status: "active",
    summary: "CPU spike detected",
    recommendation: "Investigate immediately",
    supportingEvidence: [],
    contributingEvents: ["evt-1"],
    reasoningTrace: [],
    affectedAssets: [],
    affectedSystems: ["system-1"],
    affectedEntities: [],
    nextEvaluationTime: null,
    ...overrides
  };
}

function buildDecision(overrides: Partial<DecisionAssessment> = {}): DecisionAssessment {
  return {
    decisionId: "decision-1",
    tenantId: "tenant-1",
    systemId: "system-1",
    entityId: null,
    riskAssessmentId: "risk-1",
    decisionType: "Restart",
    decisionStatus: "proposed",
    decisionScore: 70,
    confidence: 0.8,
    priority: "HIGH",
    recommendedAction: {
      decisionType: "Restart",
      description: "Restart the affected service",
      pros: [],
      cons: [],
      estimatedImpact: "impact",
      estimatedCost: 0.2,
      estimatedBenefit: 0.8,
      estimatedRiskReduction: 0.6,
      policyCompliant: true,
      requiredApprovals: [],
      rankScore: 90,
      rank: 1,
      isRecommended: true
    },
    alternativeActions: [],
    reasoningTrace: [],
    supportingEvidence: [],
    tradeOffAnalysis: [],
    estimatedImpact: "impact",
    estimatedCost: 0.2,
    estimatedBenefit: 0.8,
    estimatedRiskReduction: 0.6,
    requiredApprovals: [{ role: "operator", reason: "disruptive action" }],
    rollbackStrategy: "Revert to previous known-good state",
    executionConstraints: { requiresMaintenanceWindow: true, prerequisiteActions: [], estimatedDurationMinutes: 5, notes: "" },
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  };
}

function fullInput(overrides: Partial<NarrativeInput> = {}): NarrativeInput {
  return {
    risk: buildRisk(),
    decision: buildDecision(),
    reasoningChain: [
      { stepIndex: 0, traceType: "rule", description: "d", sourceId: "rule-1", evidenceIds: ["risk_rule:rule-1"], occurredAt: null, detail: {} },
      { stepIndex: 1, traceType: "risk", description: "d", sourceId: "risk-1", evidenceIds: ["risk_assessment:risk-1"], occurredAt: null, detail: {} }
    ],
    ruleMatches: [
      { ruleId: "rule-1", ruleName: "CPU spike rule", riskType: "cpu-spike", category: "Operational", matched: true, conditionSummary: "2 of 2 condition(s) matched" }
    ],
    policyMatches: [
      { policyId: "policy-1", policyName: "Operator approval", effect: "require_approval", matched: true, blocked: false, requiredApprovalRoles: ["operator"] }
    ],
    evidenceLinks: [
      { id: "risk_rule:rule-1", sourceType: "risk_rule", sourceId: "rule-1", description: "d", value: null, capturedAt: NOW },
      { id: "risk_assessment:risk-1", sourceType: "risk_assessment", sourceId: "risk-1", description: "d", value: null, capturedAt: NOW }
    ],
    confidence: 0.85,
    evidenceCompleteness: 1,
    generatorVersion: "1.0.0",
    ...overrides
  };
}

describe("generateNarratives", () => {
  it("produces all five non-empty narratives deterministically (same input -> same output)", () => {
    const input = fullInput();
    const first = generateNarratives(input);
    const second = generateNarratives(input);
    expect(first).toEqual(second);
    expect(first.executive.length).toBeGreaterThan(0);
    expect(first.technical.length).toBeGreaterThan(0);
    expect(first.operator.length).toBeGreaterThan(0);
    expect(first.auditor.length).toBeGreaterThan(0);
    expect(first.developerSummary.length).toBeGreaterThan(0);
  });
});

describe("buildExecutiveNarrative", () => {
  it("mentions risk level, score, and recommended action when a decision exists", () => {
    const text = buildExecutiveNarrative(fullInput());
    expect(text).toContain("HIGH");
    expect(text).toContain("82/100");
    expect(text).toContain("Restart");
  });

  it("notes no decision has been generated when decision is null", () => {
    const text = buildExecutiveNarrative(fullInput({ decision: null }));
    expect(text).toContain("No decision has been generated");
  });
});

describe("buildTechnicalNarrative", () => {
  it("includes the matched rule's condition summary and the reasoning chain trace-type sequence", () => {
    const text = buildTechnicalNarrative(fullInput());
    expect(text).toContain("2 of 2 condition(s) matched");
    expect(text).toContain("rule -> risk");
  });
});

describe("buildOperatorNarrative", () => {
  it("includes the recommended action, required approvals, and rollback strategy", () => {
    const text = buildOperatorNarrative(fullInput());
    expect(text).toContain("Restart the affected service");
    expect(text).toContain("operator");
    expect(text).toContain("Revert to previous known-good state");
  });

  it("falls back to the risk's own recommendation when no decision exists yet", () => {
    const text = buildOperatorNarrative(fullInput({ decision: null }));
    expect(text).toContain("Investigate immediately");
  });
});

describe("buildAuditorNarrative", () => {
  it("reports evidence completeness and policy compliance", () => {
    const text = buildAuditorNarrative(fullInput());
    expect(text).toContain("100%");
    expect(text).toContain("policy-compliant");
  });
});

describe("buildDeveloperSummaryNarrative", () => {
  it("includes subject ids, trace-type counts, and evidence source-type counts", () => {
    const text = buildDeveloperSummaryNarrative(fullInput());
    expect(text).toContain("riskId=risk-1");
    expect(text).toContain("decisionId=decision-1");
    expect(text).toContain("rule=1");
    expect(text).toContain("risk_rule=1");
  });
});
