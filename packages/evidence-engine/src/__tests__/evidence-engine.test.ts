import { describe, expect, it } from "vitest";
import type { RiskAssessment } from "@denarixx/risk-models";
import type { DecisionAssessment } from "@denarixx/decision-models";
import type { StoredEvent } from "@denarixx/operational-memory";
import type { CorrelationGroupSummary } from "@denarixx/incident-intelligence";
import {
  buildEvidenceFromRiskAssessment,
  buildEvidenceFromDecisionAssessment,
  buildEvidenceFromCorrelationGroup,
  buildEvidenceFromTimeline,
  buildEvidenceFromRiskRule,
  buildEvidenceFromPolicies,
  dedupeEvidenceLinks,
  validateEvidenceGrounding,
  EvidenceIntegrityError,
  computeEvidenceCompleteness,
  evidenceLinkId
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
    recommendation: "Investigate",
    supportingEvidence: [
      { id: "ev-1", riskId: "risk-1", tenantId: "tenant-1", kind: "event", refId: "evt-1", description: "Event evt-1", weight: 0.9, createdAt: NOW },
      { id: "ev-2", riskId: "risk-1", tenantId: "tenant-1", kind: "correlation", refId: "group-1", description: "Correlation group-1", weight: 0.8, createdAt: NOW }
    ],
    contributingEvents: ["evt-1"],
    reasoningTrace: [
      { step: 0, kind: "rule_matched", description: "Rule matched", detail: { ruleId: "rule-1", riskType: "cpu-spike", category: "Operational", windowMinutes: 10 } }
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
    reasoningTrace: [],
    supportingEvidence: [
      { kind: "riskAssessment", refId: "risk-1", description: "Risk assessment risk-1", weight: 1 },
      { kind: "policy", refId: "policy-1", description: "Policy policy-1", weight: 1 }
    ],
    tradeOffAnalysis: [],
    estimatedImpact: "impact",
    estimatedCost: 0.2,
    estimatedBenefit: 0.8,
    estimatedRiskReduction: 0.6,
    requiredApprovals: [],
    rollbackStrategy: "rollback",
    executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: 5, notes: "" },
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides
  };
}

describe("buildEvidenceFromRiskAssessment", () => {
  it("re-projects every supportingEvidence item and, when requested, cites the risk assessment itself", () => {
    const risk = buildRisk();
    const links = buildEvidenceFromRiskAssessment(risk, NOW, true);
    expect(links).toHaveLength(3);
    expect(links[0]!.sourceType).toBe("risk_assessment");
    expect(links[0]!.sourceId).toBe("risk-1");
    expect(links.find((l) => l.sourceType === "event")?.sourceId).toBe("evt-1");
    expect(links.find((l) => l.sourceType === "correlation_group")?.sourceId).toBe("group-1");
  });

  it("omits the self-citation by default", () => {
    const links = buildEvidenceFromRiskAssessment(buildRisk(), NOW);
    expect(links.every((l) => l.sourceType !== "risk_assessment")).toBe(true);
  });
});

describe("buildEvidenceFromDecisionAssessment", () => {
  it("re-projects supportingEvidence and maps decision evidence kinds onto canonical source types", () => {
    const decision = buildDecision();
    const links = buildEvidenceFromDecisionAssessment(decision, NOW);
    expect(links.find((l) => l.sourceId === "risk-1")?.sourceType).toBe("risk_assessment");
    expect(links.find((l) => l.sourceId === "policy-1")?.sourceType).toBe("decision_policy");
  });
});

describe("buildEvidenceFromCorrelationGroup / buildEvidenceFromTimeline / buildEvidenceFromRiskRule / buildEvidenceFromPolicies", () => {
  it("builds a correlation_group citation", () => {
    const group: CorrelationGroupSummary = {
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
    const link = buildEvidenceFromCorrelationGroup(group, NOW);
    expect(link.sourceType).toBe("correlation_group");
    expect(link.sourceId).toBe("group-1");
  });

  it("builds a single timeline window citation from a chronological event list, and null for an empty list", () => {
    const events = [
      { eventId: "evt-1", systemId: "system-1", occurredAt: "2026-07-12T00:00:00.000Z" },
      { eventId: "evt-2", systemId: "system-1", occurredAt: "2026-07-12T00:05:00.000Z" }
    ] as StoredEvent[];
    const link = buildEvidenceFromTimeline(events, NOW);
    expect(link?.sourceType).toBe("timeline");
    expect(link?.value).toMatchObject({ eventCount: 2 });
    expect(buildEvidenceFromTimeline([], NOW)).toBeNull();
  });

  it("builds a risk_rule citation", () => {
    const rule = {
      id: "rule-1",
      tenantId: "tenant-1",
      name: "CPU spike",
      description: "desc",
      category: "Operational",
      riskType: "cpu-spike",
      baseRiskLevel: "HIGH",
      enabled: true,
      windowMinutes: 10,
      conditions: { kind: "fieldExists", field: "x" },
      createdAt: NOW,
      updatedAt: NOW
    } as never;
    const link = buildEvidenceFromRiskRule(rule, NOW);
    expect(link.sourceType).toBe("risk_rule");
    expect(link.sourceId).toBe("rule-1");
  });

  it("builds one decision_policy citation per policy", () => {
    const policies = [
      { id: "policy-1", tenantId: "t", name: "P1", description: "d", policyType: "custom", conditions: {}, effect: "block" },
      { id: "policy-2", tenantId: "t", name: "P2", description: "d", policyType: "custom", conditions: {}, effect: "allow" }
    ] as never;
    const links = buildEvidenceFromPolicies(policies, NOW);
    expect(links).toHaveLength(2);
    expect(links[0]!.sourceType).toBe("decision_policy");
  });
});

describe("dedupeEvidenceLinks", () => {
  it("keeps only the first occurrence of each id", () => {
    const links = buildEvidenceFromRiskAssessment(buildRisk(), NOW, true);
    const doubled = [...links, ...links];
    expect(dedupeEvidenceLinks(doubled)).toHaveLength(links.length);
  });
});

describe("validateEvidenceGrounding", () => {
  it("does not throw when every link resolves against the known-ids index", () => {
    const links = buildEvidenceFromRiskAssessment(buildRisk(), NOW, true);
    expect(() =>
      validateEvidenceGrounding(links, {
        risk_assessment: new Set(["risk-1"]),
        event: new Set(["evt-1"]),
        correlation_group: new Set(["group-1"])
      })
    ).not.toThrow();
  });

  it("throws EvidenceIntegrityError listing every dangling link when a citation does not resolve", () => {
    const links = buildEvidenceFromRiskAssessment(buildRisk(), NOW, true);
    try {
      validateEvidenceGrounding(links, {});
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EvidenceIntegrityError);
      expect((error as InstanceType<typeof EvidenceIntegrityError>).danglingLinks.length).toBe(links.length);
    }
  });
});

describe("computeEvidenceCompleteness", () => {
  it("returns 1 for an empty reasoning chain", () => {
    expect(computeEvidenceCompleteness([])).toBe(1);
  });

  it("returns the fraction of steps that cite at least one evidence link", () => {
    const chain = [
      { stepIndex: 0, traceType: "rule" as const, description: "d", sourceId: null, evidenceIds: ["e1"], occurredAt: null, detail: {} },
      { stepIndex: 1, traceType: "risk" as const, description: "d", sourceId: null, evidenceIds: [], occurredAt: null, detail: {} }
    ];
    expect(computeEvidenceCompleteness(chain)).toBe(0.5);
  });
});

describe("evidenceLinkId", () => {
  it("is stable for the same (sourceType, sourceId) pair", () => {
    expect(evidenceLinkId("event", "evt-1")).toBe(evidenceLinkId("event", "evt-1"));
    expect(evidenceLinkId("event", "evt-1")).not.toBe(evidenceLinkId("timeline", "evt-1"));
  });
});
