import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { StoredEvent } from "@denarixx/operational-memory";
import { evaluateConditionTree, flattenTrace } from "../evaluate.js";
import { evaluateRule, evaluateRules } from "../rule.js";
import { DEFAULT_RISK_RULES } from "../defaultRules.js";
import type { RuleEvaluationContext } from "../context.js";
import type { RiskRuleDefinition } from "@denarixx/risk-models";

function buildEvent(overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    eventId: randomUUID(),
    tenantId: "tenant-1",
    systemId: "reactor-control",
    source: "sensor-array",
    edition: "software-operations",
    eventType: "sensor.reading",
    occurredAt: new Date().toISOString(),
    receivedAt: new Date().toISOString(),
    severity: "info",
    title: "Sensor reading",
    description: "Routine sensor reading",
    payload: {},
    correlationId: null,
    parentEventId: null,
    entityId: null,
    deviceId: null,
    sessionId: null,
    traceId: null,
    requestId: null,
    tags: [],
    createdAt: new Date().toISOString(),
    evidence: [],
    ...overrides
  };
}

function buildRule(overrides: Partial<RiskRuleDefinition> = {}): RiskRuleDefinition {
  return {
    id: "rule-1",
    tenantId: "tenant-1",
    name: "Test rule",
    description: "Test rule",
    category: "Operational",
    riskType: "test",
    baseRiskLevel: "MEDIUM",
    enabled: true,
    windowMinutes: 10,
    conditions: { kind: "fieldExists", fact: "event.correlationId", exists: true },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides
  };
}

describe("evaluateConditionTree - leaf conditions", () => {
  it("fieldCompare: matches a numeric threshold breach", () => {
    const context: RuleEvaluationContext = {
      event: buildEvent({ payload: { temperature: 95 } }),
      groupEvents: [],
      system: null
    };
    const trace = evaluateConditionTree({ kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 }, context);
    expect(trace.matched).toBe(true);
  });

  it("fieldCompare: does not match when below threshold", () => {
    const context: RuleEvaluationContext = { event: buildEvent({ payload: { temperature: 50 } }), groupEvents: [], system: null };
    const trace = evaluateConditionTree({ kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 }, context);
    expect(trace.matched).toBe(false);
  });

  it("fieldCompare: does not match (not throw) when the fact is missing", () => {
    const context: RuleEvaluationContext = { event: buildEvent({ payload: {} }), groupEvents: [], system: null };
    const trace = evaluateConditionTree({ kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 }, context);
    expect(trace.matched).toBe(false);
  });

  it("fieldCompare: supports == on non-numeric (boolean) values", () => {
    const context: RuleEvaluationContext = {
      event: buildEvent({ payload: { pressureAbnormal: true } }),
      groupEvents: [],
      system: null
    };
    const trace = evaluateConditionTree({ kind: "fieldCompare", fact: "event.payload.pressureAbnormal", op: "==", value: true }, context);
    expect(trace.matched).toBe(true);
  });

  it("fieldExists: matches presence/absence correctly", () => {
    const withCorrelation: RuleEvaluationContext = { event: buildEvent({ correlationId: "corr-1" }), groupEvents: [], system: null };
    const withoutCorrelation: RuleEvaluationContext = { event: buildEvent({ correlationId: null }), groupEvents: [], system: null };
    expect(evaluateConditionTree({ kind: "fieldExists", fact: "event.correlationId", exists: true }, withCorrelation).matched).toBe(true);
    expect(evaluateConditionTree({ kind: "fieldExists", fact: "event.correlationId", exists: true }, withoutCorrelation).matched).toBe(false);
  });

  it("severityAtLeast: ranks severities correctly (info < low < medium < high < critical)", () => {
    const highEvent: RuleEvaluationContext = { event: buildEvent({ severity: "high" }), groupEvents: [], system: null };
    const infoEvent: RuleEvaluationContext = { event: buildEvent({ severity: "info" }), groupEvents: [], system: null };
    expect(evaluateConditionTree({ kind: "severityAtLeast", severity: "medium" }, highEvent).matched).toBe(true);
    expect(evaluateConditionTree({ kind: "severityAtLeast", severity: "medium" }, infoEvent).matched).toBe(false);
  });

  it("correlationSizeAtLeast: counts groupEvents (which includes the triggering event)", () => {
    const event = buildEvent();
    const context: RuleEvaluationContext = { event, groupEvents: [event, buildEvent(), buildEvent()], system: null };
    expect(evaluateConditionTree({ kind: "correlationSizeAtLeast", count: 3 }, context).matched).toBe(true);
    expect(evaluateConditionTree({ kind: "correlationSizeAtLeast", count: 4 }, context).matched).toBe(false);
  });

  it("fieldVariance: matches when values disagree beyond tolerance", () => {
    const groupEvents = [
      buildEvent({ payload: { sensorReading: 20 } }),
      buildEvent({ payload: { sensorReading: 30 } })
    ];
    const context: RuleEvaluationContext = { event: groupEvents[0]!, groupEvents, system: null };
    const trace = evaluateConditionTree(
      { kind: "fieldVariance", fact: "event.payload.sensorReading", op: "disagreesAcrossGroup", tolerance: 5, minSamples: 2 },
      context
    );
    expect(trace.matched).toBe(true);
  });

  it("fieldVariance: does not match when values agree within tolerance", () => {
    const groupEvents = [
      buildEvent({ payload: { sensorReading: 20 } }),
      buildEvent({ payload: { sensorReading: 22 } })
    ];
    const context: RuleEvaluationContext = { event: groupEvents[0]!, groupEvents, system: null };
    const trace = evaluateConditionTree(
      { kind: "fieldVariance", fact: "event.payload.sensorReading", op: "disagreesAcrossGroup", tolerance: 5, minSamples: 2 },
      context
    );
    expect(trace.matched).toBe(false);
  });

  it("fieldVariance: does not match (insufficient samples) rather than assuming agreement", () => {
    const groupEvents = [buildEvent({ payload: { sensorReading: 20 } })];
    const context: RuleEvaluationContext = { event: groupEvents[0]!, groupEvents, system: null };
    const trace = evaluateConditionTree(
      { kind: "fieldVariance", fact: "event.payload.sensorReading", op: "disagreesAcrossGroup", tolerance: 5, minSamples: 2 },
      context
    );
    expect(trace.matched).toBe(false);
    expect(trace.description).toContain("insufficient samples");
  });
});

describe("evaluateConditionTree - composition", () => {
  it("all: requires every child to match", () => {
    const context: RuleEvaluationContext = { event: buildEvent({ payload: { a: 1, b: 2 } }), groupEvents: [], system: null };
    const tree = {
      kind: "all" as const,
      conditions: [
        { kind: "fieldCompare" as const, fact: "event.payload.a", op: "==" as const, value: 1 },
        { kind: "fieldCompare" as const, fact: "event.payload.b", op: "==" as const, value: 999 }
      ]
    };
    expect(evaluateConditionTree(tree, context).matched).toBe(false);
  });

  it("any: requires at least one child to match", () => {
    const context: RuleEvaluationContext = { event: buildEvent({ payload: { a: 1 } }), groupEvents: [], system: null };
    const tree = {
      kind: "any" as const,
      conditions: [
        { kind: "fieldCompare" as const, fact: "event.payload.a", op: "==" as const, value: 999 },
        { kind: "severityAtLeast" as const, severity: "info" as const }
      ]
    };
    expect(evaluateConditionTree(tree, context).matched).toBe(true);
  });

  it("not: inverts its child", () => {
    const context: RuleEvaluationContext = { event: buildEvent({ severity: "info" }), groupEvents: [], system: null };
    const tree = { kind: "not" as const, condition: { kind: "severityAtLeast" as const, severity: "high" as const } };
    expect(evaluateConditionTree(tree, context).matched).toBe(true);
  });

  it("flattenTrace produces one entry per node in the tree, matched and unmatched alike", () => {
    const context: RuleEvaluationContext = { event: buildEvent({ severity: "info" }), groupEvents: [], system: null };
    const tree = {
      kind: "all" as const,
      conditions: [
        { kind: "severityAtLeast" as const, severity: "high" as const },
        { kind: "correlationSizeAtLeast" as const, count: 1 }
      ]
    };
    const trace = evaluateConditionTree(tree, context);
    const flat = flattenTrace(trace);
    expect(flat).toHaveLength(3); // the "all" node + its two children
  });
});

describe("evaluateRule / evaluateRules", () => {
  it("evaluateRule reports both the rule and whether it matched", () => {
    const rule = buildRule({ conditions: { kind: "severityAtLeast", severity: "high" } });
    const context: RuleEvaluationContext = { event: buildEvent({ severity: "critical" }), groupEvents: [], system: null };
    const result = evaluateRule(rule, context);
    expect(result.matched).toBe(true);
    expect(result.rule.id).toBe(rule.id);
  });

  it("evaluateRules skips disabled rules entirely", () => {
    const enabledRule = buildRule({ id: "enabled", enabled: true, conditions: { kind: "severityAtLeast", severity: "info" } });
    const disabledRule = buildRule({ id: "disabled", enabled: false, conditions: { kind: "severityAtLeast", severity: "info" } });
    const context: RuleEvaluationContext = { event: buildEvent(), groupEvents: [], system: null };
    const results = evaluateRules([enabledRule, disabledRule], context);
    expect(results.map((r) => r.rule.id)).toEqual(["enabled"]);
  });
});

describe("DEFAULT_RISK_RULES", () => {
  it("the temperature/pressure/disagreement example rule matches the spec's own example scenario", () => {
    const rule: RiskRuleDefinition = {
      ...DEFAULT_RISK_RULES[0]!,
      id: "default-0",
      tenantId: "tenant-1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const a = buildEvent({ payload: { temperature: 95, pressureAbnormal: true, sensorReading: 10 } });
    const b = buildEvent({ payload: { temperature: 94, pressureAbnormal: true, sensorReading: 20 } });
    const context: RuleEvaluationContext = { event: a, groupEvents: [a, b], system: null };
    expect(evaluateRule(rule, context).matched).toBe(true);
  });

  it("the critical-severity example rule matches a single critical event with no correlation", () => {
    const rule: RiskRuleDefinition = {
      ...DEFAULT_RISK_RULES[2]!,
      id: "default-2",
      tenantId: "tenant-1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const event = buildEvent({ severity: "critical" });
    const context: RuleEvaluationContext = { event, groupEvents: [event], system: null };
    expect(evaluateRule(rule, context).matched).toBe(true);
  });
});
