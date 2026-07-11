import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { StoredEvent } from "@denarixx/operational-memory";
import type { RiskRuleDefinition, RiskEvidenceItem } from "@denarixx/risk-models";
import { DEFAULT_RISK_SCORING_WEIGHTS, DEFAULT_RISK_LEVEL_THRESHOLDS, DEFAULT_CRITICALITY_MULTIPLIERS } from "@denarixx/risk-models";
import { evaluateConditionTree, type RuleEvaluationContext } from "@denarixx/risk-rules";
import { computeRiskScore } from "@denarixx/risk-scoring";
import { buildReasoningTrace, buildSummary, buildRecommendation } from "../index.js";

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
    severity: "critical",
    title: "Sensor reading",
    description: "Routine sensor reading",
    payload: { temperature: 95 },
    correlationId: null,
    parentEventId: null,
    entityId: "reactor-1",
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

function buildRule(): RiskRuleDefinition {
  return {
    id: "rule-1",
    tenantId: "tenant-1",
    name: "Critical sensor reading",
    description: "Fires on any critical-severity sensor event",
    category: "Safety",
    riskType: "critical-sensor",
    baseRiskLevel: "CRITICAL",
    enabled: true,
    windowMinutes: 5,
    conditions: { kind: "severityAtLeast", severity: "critical" },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function buildEvidence(riskId: string): RiskEvidenceItem[] {
  return [
    {
      id: "ev-1",
      riskId,
      tenantId: "tenant-1",
      kind: "event",
      refId: "some-event-id",
      description: "Critical severity event observed on reactor-control",
      weight: 0.9,
      createdAt: new Date().toISOString()
    }
  ];
}

describe("buildReasoningTrace / buildSummary / buildRecommendation", () => {
  it("builds a complete, evidence-cited explanation for a matched critical rule", () => {
    const event = buildEvent();
    const rule = buildRule();
    const context: RuleEvaluationContext = { event, groupEvents: [event], system: { systemId: "reactor-control", criticality: "critical" } };
    const conditionTrace = evaluateConditionTree(rule.conditions, context);
    expect(conditionTrace.matched).toBe(true);

    // Every factor pushed to (or past) its normalization cap, so this
    // scenario deterministically lands in the CRITICAL band regardless of
    // the exact default weights - illustrating the full pipeline on a
    // genuinely severe case, not asserting a coincidental score.
    const scoring = computeRiskScore(
      {
        severity: event.severity,
        frequencyCount: 20,
        recurrenceCount: 10,
        occurredAt: event.occurredAt,
        now: event.occurredAt,
        correlationGroupSize: 10,
        evidenceReliabilities: [1, 1, 1],
        systemCriticality: "critical",
        criticalityMultipliers: DEFAULT_CRITICALITY_MULTIPLIERS,
        historicalOccurrenceCount: 20,
        activeIncidentOverlapCount: 10
      },
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    );
    expect(scoring.level).toBe("CRITICAL");

    const evidence = buildEvidence("risk-1");
    const explanationInput = {
      rule,
      conditionTrace,
      scoring,
      evidence,
      systemId: "reactor-control",
      entityId: "reactor-1"
    };

    const trace = buildReasoningTrace(explanationInput);
    expect(trace.some((s) => s.kind === "rule_matched")).toBe(true);
    expect(trace.some((s) => s.kind === "condition_evaluated")).toBe(true);
    expect(trace.some((s) => s.kind === "scoring_factor")).toBe(true);
    expect(trace.some((s) => s.kind === "evidence_cited")).toBe(true);
    // Steps are sequentially numbered starting at 0, no gaps.
    expect(trace.map((s) => s.step)).toEqual(trace.map((_, i) => i));

    const summary = buildSummary(explanationInput);
    expect(summary).toContain("reactor-control");
    expect(summary).toContain("reactor-1");
    expect(summary).toContain("CRITICAL");
    expect(summary).toContain("critical-sensor");

    const recommendation = buildRecommendation(explanationInput);
    expect(recommendation.toLowerCase()).toContain("immediate action");
    expect(recommendation).toContain("reactor-control");
  });

  it("produces the exact same summary and recommendation for the exact same input (deterministic, not generative)", () => {
    const event = buildEvent();
    const rule = buildRule();
    const context: RuleEvaluationContext = { event, groupEvents: [event], system: null };
    const conditionTrace = evaluateConditionTree(rule.conditions, context);
    const scoring = computeRiskScore(
      {
        severity: event.severity,
        frequencyCount: 1,
        recurrenceCount: 0,
        occurredAt: event.occurredAt,
        now: event.occurredAt,
        correlationGroupSize: 1,
        evidenceReliabilities: [0.9],
        systemCriticality: "standard",
        criticalityMultipliers: DEFAULT_CRITICALITY_MULTIPLIERS,
        historicalOccurrenceCount: 0,
        activeIncidentOverlapCount: 0
      },
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    );
    const input = { rule, conditionTrace, scoring, evidence: buildEvidence("risk-2"), systemId: "reactor-control", entityId: null };

    const summaryA = buildSummary(input);
    const summaryB = buildSummary(input);
    expect(summaryA).toBe(summaryB);

    const recA = buildRecommendation(input);
    const recB = buildRecommendation(input);
    expect(recA).toBe(recB);
  });

  it("produces a different recommendation template per risk level", () => {
    const event = buildEvent();
    const rule = buildRule();
    const context: RuleEvaluationContext = { event, groupEvents: [event], system: null };
    const conditionTrace = evaluateConditionTree(rule.conditions, context);

    const levels: Array<"NONE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"> = ["NONE", "LOW", "MEDIUM", "HIGH", "CRITICAL"];
    const recommendations = levels.map((level) =>
      buildRecommendation({
        rule,
        conditionTrace,
        scoring: { score: 0, level, confidence: 0, factors: [] },
        evidence: [],
        systemId: "reactor-control",
        entityId: null
      })
    );
    expect(new Set(recommendations).size).toBe(levels.length);
  });

  it("includes an unmatched-condition trace entry when a composite rule only partially matches", () => {
    const event = buildEvent({ severity: "low", payload: {} });
    const rule: RiskRuleDefinition = {
      ...buildRule(),
      conditions: {
        kind: "all",
        conditions: [
          { kind: "severityAtLeast", severity: "critical" },
          { kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 }
        ]
      }
    };
    const context: RuleEvaluationContext = { event, groupEvents: [event], system: null };
    const conditionTrace = evaluateConditionTree(rule.conditions, context);
    expect(conditionTrace.matched).toBe(false);

    const scoring = computeRiskScore(
      {
        severity: event.severity,
        frequencyCount: 0,
        recurrenceCount: 0,
        occurredAt: event.occurredAt,
        now: event.occurredAt,
        correlationGroupSize: 1,
        evidenceReliabilities: [],
        systemCriticality: "standard",
        criticalityMultipliers: DEFAULT_CRITICALITY_MULTIPLIERS,
        historicalOccurrenceCount: 0,
        activeIncidentOverlapCount: 0
      },
      DEFAULT_RISK_SCORING_WEIGHTS,
      DEFAULT_RISK_LEVEL_THRESHOLDS
    );

    const trace = buildReasoningTrace({ rule, conditionTrace, scoring, evidence: [], systemId: "reactor-control", entityId: null });
    const unmatchedSteps = trace.filter((s) => s.kind === "condition_evaluated" && s.detail?.matched === false);
    expect(unmatchedSteps.length).toBeGreaterThan(0);
  });
});
