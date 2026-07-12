import { describe, expect, it } from "vitest";
import type { RiskAssessment, RiskRuleDefinition } from "@denarixx/risk-models";
import type { DecisionAssessment, DecisionPolicyDefinition } from "@denarixx/decision-models";
import type { StoredEvent } from "@denarixx/operational-memory";
import type { CorrelationGroupSummary } from "@denarixx/incident-intelligence";
import type { ReasoningInput } from "../index.js";
import { buildReasoningChain, buildRuleMatches, buildPolicyMatches } from "../index.js";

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
    recommendation: "Investigate",
    supportingEvidence: [],
    contributingEvents: ["evt-1"],
    reasoningTrace: [
      {
        step: 0,
        kind: "rule_matched",
        description: 'Rule "CPU spike rule 14" matched.',
        detail: { ruleId: "rule-14", riskType: "cpu-spike", category: "Operational", windowMinutes: 10 }
      },
      { step: 1, kind: "condition_evaluated", description: "cond a", detail: { matched: true } },
      { step: 2, kind: "condition_evaluated", description: "cond b", detail: { matched: false } }
    ],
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
      description: "Restart",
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
    reasoningTrace: [
      {
        step: 0,
        kind: "policy_evaluated",
        description: "Evaluated 1 matching decision policy; no candidates blocked; 1 approval(s) required.",
        detail: { blockedDecisionTypes: [], matchedPolicyIds: ["policy-1"] }
      },
      {
        step: 1,
        kind: "option_ranked",
        description: 'Ranked 2 candidate(s); recommended "Restart" (score 90).',
        detail: { ranking: [{ decisionType: "Restart", rank: 1, rankScore: 90 }] }
      }
    ],
    supportingEvidence: [],
    tradeOffAnalysis: [],
    estimatedImpact: "impact",
    estimatedCost: 0.2,
    estimatedBenefit: 0.8,
    estimatedRiskReduction: 0.6,
    requiredApprovals: [{ role: "operator", reason: "disruptive action" }],
    rollbackStrategy: "rollback",
    executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: 5, notes: "" },
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  };
}

const rule: RiskRuleDefinition = {
  id: "rule-14",
  tenantId: "tenant-1",
  name: "CPU spike rule 14",
  description: "desc",
  category: "Operational",
  riskType: "cpu-spike",
  baseRiskLevel: "HIGH",
  enabled: true,
  windowMinutes: 10,
  conditions: { kind: "fieldExists", field: "x" } as never,
  createdAt: NOW,
  updatedAt: NOW
};

const correlationGroup: CorrelationGroupSummary = {
  id: "group-1",
  tenantId: "tenant-1",
  firstEventAt: NOW,
  lastActivityAt: NOW,
  eventCount: 3,
  matchedKeys: ["systemId"],
  status: "active",
  createdAt: NOW,
  updatedAt: NOW
};

const timelineEvents = [
  { eventId: "evt-1", systemId: "system-1", occurredAt: "2026-07-12T00:00:00.000Z" },
  { eventId: "evt-2", systemId: "system-1", occurredAt: "2026-07-12T00:05:00.000Z" }
] as StoredEvent[];

const policy: DecisionPolicyDefinition = {
  id: "policy-1",
  tenantId: "tenant-1",
  name: "Require operator approval",
  description: "desc",
  policyType: "approval",
  conditions: { kind: "fieldExists", field: "x" } as never,
  effect: "require_approval",
  effectParams: null,
  enabled: true,
  priority: 0,
  createdAt: NOW,
  updatedAt: NOW
};

function fullInput(overrides: Partial<ReasoningInput> = {}): ReasoningInput {
  return {
    risk: buildRisk(),
    matchedRule: rule,
    correlationGroup,
    timelineEvents,
    decision: buildDecision(),
    matchedPolicies: [policy],
    now: NOW,
    ...overrides
  };
}

describe("buildReasoningChain", () => {
  it("builds the full worked chain (timeline -> correlation -> rule -> risk -> policy -> decision) when every input is present", () => {
    const chain = buildReasoningChain(fullInput());
    expect(chain.map((s) => s.traceType)).toEqual(["timeline", "correlation", "rule", "risk", "policy", "decision"]);
    expect(chain.map((s) => s.stepIndex)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("omits timeline/correlation/policy/decision steps when their underlying data is absent", () => {
    const chain = buildReasoningChain(
      fullInput({ correlationGroup: null, timelineEvents: [], decision: null, matchedPolicies: [] })
    );
    expect(chain.map((s) => s.traceType)).toEqual(["rule", "risk"]);
  });

  it("always includes rule and risk steps for a risk-only subject", () => {
    const chain = buildReasoningChain(fullInput({ decision: null, matchedPolicies: [], correlationGroup: null, timelineEvents: [] }));
    expect(chain).toHaveLength(2);
    expect(chain[0]!.traceType).toBe("rule");
    expect(chain[1]!.traceType).toBe("risk");
  });

  it("cites the risk rule and risk assessment as evidence on their respective steps", () => {
    const chain = buildReasoningChain(fullInput());
    const ruleStep = chain.find((s) => s.traceType === "rule")!;
    const riskStep = chain.find((s) => s.traceType === "risk")!;
    expect(ruleStep.evidenceIds).toContain("risk_rule:rule-14");
    expect(riskStep.evidenceIds).toContain("risk_assessment:risk-1");
  });
});

describe("buildRuleMatches", () => {
  it("returns exactly one match with a condition summary counting matched vs total condition steps", () => {
    const matches = buildRuleMatches(buildRisk(), rule);
    expect(matches).toHaveLength(1);
    expect(matches[0]!.ruleId).toBe("rule-14");
    expect(matches[0]!.matched).toBe(true);
    expect(matches[0]!.conditionSummary).toBe("1 of 2 condition(s) matched");
  });

  it("falls back to the reasoningTrace's own ruleId when no live rule definition is available", () => {
    const matches = buildRuleMatches(buildRisk(), null);
    expect(matches[0]!.ruleId).toBe("rule-14");
  });
});

describe("buildPolicyMatches", () => {
  it("marks a require_approval policy as matched, not blocked, and attributes the decision's required approvals to it", () => {
    const matches = buildPolicyMatches(buildDecision(), [policy]);
    expect(matches).toHaveLength(1);
    expect(matches[0]!.blocked).toBe(false);
    expect(matches[0]!.requiredApprovalRoles).toEqual(["operator"]);
  });

  it("marks a block-effect policy as blocked", () => {
    const blockPolicy: DecisionPolicyDefinition = { ...policy, id: "policy-2", effect: "block" };
    const matches = buildPolicyMatches(buildDecision(), [blockPolicy]);
    expect(matches[0]!.blocked).toBe(true);
    expect(matches[0]!.requiredApprovalRoles).toEqual([]);
  });

  it("returns an empty array when no policies matched", () => {
    expect(buildPolicyMatches(buildDecision(), [])).toEqual([]);
  });
});
