import { describe, expect, it } from "vitest";
import type { RiskAssessment } from "@denarixx/risk-models";
import type { DecisionPolicyDefinition } from "@denarixx/decision-models";
import { evaluatePolicyConditionTree, flattenPolicyTrace, isWithinMaintenanceWindow } from "../evaluate.js";
import { evaluatePolicies } from "../policy.js";
import { DEFAULT_DECISION_POLICIES } from "../defaultPolicies.js";
import type { PolicyEvaluationContext } from "../context.js";

function buildRiskAssessment(overrides: Partial<RiskAssessment> = {}): RiskAssessment {
  return {
    riskId: "risk-1",
    tenantId: "tenant-1",
    systemId: "reactor-control",
    entityId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    riskType: "test-risk",
    category: "Operational",
    riskLevel: "MEDIUM",
    riskScore: 50,
    confidence: 0.6,
    status: "active",
    summary: "test summary",
    recommendation: "test recommendation",
    supportingEvidence: [],
    contributingEvents: [],
    reasoningTrace: [],
    affectedAssets: [],
    affectedSystems: ["reactor-control"],
    affectedEntities: [],
    nextEvaluationTime: null,
    ...overrides
  };
}

function buildContext(overrides: Partial<PolicyEvaluationContext> = {}): PolicyEvaluationContext {
  return {
    riskAssessment: buildRiskAssessment(),
    decisionType: "Restart",
    system: { systemId: "reactor-control", criticality: "standard" },
    now: "2026-07-13T12:00:00.000Z", // a Monday, within business hours
    maintenanceWindows: [],
    ...overrides
  };
}

function buildPolicy(overrides: Partial<DecisionPolicyDefinition> = {}): DecisionPolicyDefinition {
  return {
    id: "policy-1",
    tenantId: "tenant-1",
    name: "Test policy",
    description: "Test policy",
    policyType: "custom",
    conditions: { kind: "fieldExists", fact: "risk.riskType", exists: true },
    effect: "allow",
    effectParams: null,
    enabled: true,
    priority: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides
  };
}

describe("evaluatePolicyConditionTree - leaf conditions", () => {
  it("fieldCompare: matches against a risk fact", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "fieldCompare", fact: "risk.riskScore", op: ">=", value: 50 },
      buildContext({ riskAssessment: buildRiskAssessment({ riskScore: 60 }) })
    );
    expect(trace.matched).toBe(true);
    expect(trace.factValue).toBe(60);
  });

  it("riskLevelAtLeast: HIGH matches a floor of MEDIUM", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "riskLevelAtLeast", level: "MEDIUM" },
      buildContext({ riskAssessment: buildRiskAssessment({ riskLevel: "HIGH" }) })
    );
    expect(trace.matched).toBe(true);
  });

  it("riskLevelAtLeast: LOW does not match a floor of HIGH", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "riskLevelAtLeast", level: "HIGH" },
      buildContext({ riskAssessment: buildRiskAssessment({ riskLevel: "LOW" }) })
    );
    expect(trace.matched).toBe(false);
  });

  it("inMaintenanceWindow: true when now falls inside a configured window", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "inMaintenanceWindow", inWindow: true },
      buildContext({
        now: "2026-07-13T02:00:00.000Z",
        maintenanceWindows: [{ start: "2026-07-13T01:00:00.000Z", end: "2026-07-13T03:00:00.000Z" }]
      })
    );
    expect(trace.matched).toBe(true);
  });

  it("inMaintenanceWindow: false when now falls outside every configured window", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "inMaintenanceWindow", inWindow: true },
      buildContext({
        now: "2026-07-13T12:00:00.000Z",
        maintenanceWindows: [{ start: "2026-07-13T01:00:00.000Z", end: "2026-07-13T03:00:00.000Z" }]
      })
    );
    expect(trace.matched).toBe(false);
  });

  it("timeOfDayBetween: supports a range that wraps past midnight", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "timeOfDayBetween", startHourUtc: 22, endHourUtc: 4 },
      buildContext({ now: "2026-07-13T23:30:00.000Z" })
    );
    expect(trace.matched).toBe(true);
  });

  it("dayOfWeekIn: Monday (2026-07-13) matches [1,2,3,4,5]", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "dayOfWeekIn", days: [1, 2, 3, 4, 5] },
      buildContext({ now: "2026-07-13T12:00:00.000Z" })
    );
    expect(trace.matched).toBe(true);
  });

  it("dayOfWeekIn: Sunday (2026-07-12) does not match [1,2,3,4,5]", () => {
    const trace = evaluatePolicyConditionTree(
      { kind: "dayOfWeekIn", days: [1, 2, 3, 4, 5] },
      buildContext({ now: "2026-07-12T12:00:00.000Z" })
    );
    expect(trace.matched).toBe(false);
  });
});

describe("evaluatePolicyConditionTree - composition", () => {
  it("all/any/not compose and every branch appears in the flattened trace, matched or not", () => {
    const tree = {
      kind: "all" as const,
      conditions: [
        { kind: "riskLevelAtLeast" as const, level: "MEDIUM" as const },
        { kind: "not" as const, condition: { kind: "inMaintenanceWindow" as const, inWindow: true } }
      ]
    };
    const trace = evaluatePolicyConditionTree(tree, buildContext());
    expect(trace.matched).toBe(true);
    const flat = flattenPolicyTrace(trace);
    expect(flat.length).toBe(4); // all, riskLevelAtLeast, not, inMaintenanceWindow
  });
});

describe("isWithinMaintenanceWindow", () => {
  it("is inclusive of both window boundaries", () => {
    const windows = [{ start: "2026-07-13T01:00:00.000Z", end: "2026-07-13T03:00:00.000Z" }];
    expect(isWithinMaintenanceWindow("2026-07-13T01:00:00.000Z", windows)).toBe(true);
    expect(isWithinMaintenanceWindow("2026-07-13T03:00:00.000Z", windows)).toBe(true);
    expect(isWithinMaintenanceWindow("2026-07-13T03:00:00.001Z", windows)).toBe(false);
  });
});

describe("evaluatePolicies - aggregate outcome", () => {
  it("a block effect blocks the option even when a lower-priority policy would allow it", () => {
    const blockPolicy = buildPolicy({
      id: "block-1",
      effect: "block",
      priority: 5,
      conditions: { kind: "fieldExists", fact: "risk.riskType", exists: true }
    });
    const allowPolicy = buildPolicy({ id: "allow-1", effect: "allow", priority: 0 });
    const outcome = evaluatePolicies([allowPolicy, blockPolicy], buildContext());
    expect(outcome.blocked).toBe(true);
    expect(outcome.blockedByPolicyIds).toEqual(["block-1"]);
  });

  it("require_approval effects accumulate and dedupe by role", () => {
    const p1 = buildPolicy({
      id: "approval-1",
      effect: "require_approval",
      effectParams: { approval: { role: "operator", reason: "reason A" } }
    });
    const p2 = buildPolicy({
      id: "approval-2",
      effect: "require_approval",
      effectParams: { approval: { role: "operator", reason: "reason B (duplicate role)" } }
    });
    const p3 = buildPolicy({
      id: "approval-3",
      effect: "require_approval",
      effectParams: { approval: { role: "safety-officer", reason: "reason C" } }
    });
    const outcome = evaluatePolicies([p1, p2, p3], buildContext());
    expect(outcome.requiredApprovals).toHaveLength(2);
    expect(outcome.requiredApprovals.map((a) => a.role).sort()).toEqual(["operator", "safety-officer"]);
  });

  it("adjust_priority effects sum across every matching policy", () => {
    const p1 = buildPolicy({ id: "adj-1", effect: "adjust_priority", effectParams: { priorityDelta: 1 } });
    const p2 = buildPolicy({ id: "adj-2", effect: "adjust_priority", effectParams: { priorityDelta: 2 } });
    const outcome = evaluatePolicies([p1, p2], buildContext());
    expect(outcome.priorityDelta).toBe(3);
  });

  it("a disabled policy is skipped entirely, even if its conditions would match", () => {
    const blockPolicy = buildPolicy({ id: "block-1", effect: "block", enabled: false });
    const outcome = evaluatePolicies([blockPolicy], buildContext());
    expect(outcome.blocked).toBe(false);
    expect(outcome.results).toHaveLength(0);
  });

  it("a non-matching policy contributes no effect but still appears in results", () => {
    const policy = buildPolicy({
      id: "no-match",
      effect: "block",
      conditions: { kind: "riskLevelAtLeast", level: "CRITICAL" }
    });
    const outcome = evaluatePolicies([policy], buildContext({ riskAssessment: buildRiskAssessment({ riskLevel: "LOW" }) }));
    expect(outcome.blocked).toBe(false);
    expect(outcome.results).toHaveLength(1);
    expect(outcome.results[0]!.matched).toBe(false);
  });
});

describe("DEFAULT_DECISION_POLICIES", () => {
  it("the approval policy requires operator sign-off for Shutdown against a HIGH risk", () => {
    const policies: DecisionPolicyDefinition[] = DEFAULT_DECISION_POLICIES.map((p, i) => ({
      ...p,
      id: `default-${i}`,
      tenantId: "tenant-1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }));
    const outcome = evaluatePolicies(
      policies,
      buildContext({ decisionType: "Shutdown", riskAssessment: buildRiskAssessment({ riskLevel: "HIGH" }), now: "2026-07-13T12:00:00.000Z" })
    );
    expect(outcome.requiredApprovals.some((a) => a.role === "operator")).toBe(true);
    // Shutdown is also disruptive and there is no maintenance window configured, so it is blocked too.
    expect(outcome.blocked).toBe(true);
  });

  it("the maintenance-window policy does not block Restart once inside a configured window", () => {
    const policies: DecisionPolicyDefinition[] = DEFAULT_DECISION_POLICIES.map((p, i) => ({
      ...p,
      id: `default-${i}`,
      tenantId: "tenant-1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }));
    const outcome = evaluatePolicies(
      policies,
      buildContext({
        decisionType: "Restart",
        riskAssessment: buildRiskAssessment({ riskLevel: "LOW" }),
        now: "2026-07-13T02:00:00.000Z",
        maintenanceWindows: [{ start: "2026-07-13T01:00:00.000Z", end: "2026-07-13T03:00:00.000Z" }]
      })
    );
    expect(outcome.blocked).toBe(false);
  });

  it("the time-based policy escalates priority for HIGH risk reported off-hours", () => {
    const policies: DecisionPolicyDefinition[] = DEFAULT_DECISION_POLICIES.map((p, i) => ({
      ...p,
      id: `default-${i}`,
      tenantId: "tenant-1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }));
    const outcome = evaluatePolicies(
      policies,
      buildContext({
        decisionType: "Notify",
        riskAssessment: buildRiskAssessment({ riskLevel: "CRITICAL" }),
        now: "2026-07-12T03:00:00.000Z" // Sunday, 3am UTC
      })
    );
    expect(outcome.priorityDelta).toBe(1);
  });
});
