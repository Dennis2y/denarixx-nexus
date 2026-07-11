import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { correlateEvent } from "@denarixx/incident-intelligence";
import { getEventRecordById } from "@denarixx/operational-memory";
import type { RiskRuleInput } from "@denarixx/risk-models";
import { evaluateRiskForEvent, createRule, listAllRules, getRiskHistoryList } from "../index.js";
import { createTestTenant, ingestForRisk, setSystemCriticality } from "./fixtures.js";

const T0 = new Date("2026-07-11T10:00:00.000Z").getTime();
const at = (minutesOffset: number) => new Date(T0 + minutesOffset * 60_000).toISOString();

function criticalSeverityRule(): RiskRuleInput {
  return {
    name: "Critical severity",
    description: "Any critical-severity event is a risk",
    category: "Safety",
    riskType: "critical-severity",
    baseRiskLevel: "CRITICAL",
    enabled: true,
    windowMinutes: 5,
    conditions: { kind: "severityAtLeast", severity: "critical" }
  };
}

function highTemperatureRule(): RiskRuleInput {
  return {
    name: "High temperature",
    description: "Temperature over threshold",
    category: "Operational",
    riskType: "high-temperature",
    baseRiskLevel: "HIGH",
    enabled: true,
    windowMinutes: 10,
    conditions: { kind: "fieldCompare", fact: "event.payload.temperature", op: ">", value: 90 }
  };
}

describe("evaluateRiskForEvent", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("creates one evidence-backed risk assessment for a single matching event", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const eventId = await ingestForRisk(db, tenantContext, { severity: "critical", occurredAt: at(0) });
    const assessments = await evaluateRiskForEvent(db, tenantContext, eventId, { now: at(0) });

    expect(assessments).toHaveLength(1);
    const assessment = assessments[0]!;
    expect(assessment.riskType).toBe("critical-severity");
    expect(assessment.riskLevel).not.toBe("NONE");
    expect(assessment.status).toBe("active");
    expect(assessment.supportingEvidence.length).toBeGreaterThan(0);
    expect(assessment.contributingEvents).toContain(eventId);
    expect(assessment.reasoningTrace.some((s) => s.kind === "rule_matched")).toBe(true);
    expect(assessment.reasoningTrace.some((s) => s.kind === "scoring_factor")).toBe(true);
    expect(assessment.reasoningTrace.some((s) => s.kind === "evidence_cited")).toBe(true);
    expect(assessment.summary.length).toBeGreaterThan(0);
    expect(assessment.recommendation.length).toBeGreaterThan(0);
  });

  it("does not create an assessment when no rule condition matches", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const eventId = await ingestForRisk(db, tenantContext, { severity: "info", occurredAt: at(0) });
    const assessments = await evaluateRiskForEvent(db, tenantContext, eventId, { now: at(0) });

    expect(assessments).toHaveLength(0);
  });

  it("skips a disabled rule entirely", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, { ...criticalSeverityRule(), enabled: false });

    const eventId = await ingestForRisk(db, tenantContext, { severity: "critical", occurredAt: at(0) });
    const assessments = await evaluateRiskForEvent(db, tenantContext, eventId, { now: at(0) });

    expect(assessments).toHaveLength(0);
  });

  it("a single event matching two distinct rules produces two distinct assessments", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());
    await createRule(db, tenantContext, highTemperatureRule());

    const eventId = await ingestForRisk(db, tenantContext, {
      severity: "critical",
      payload: { temperature: 99 },
      occurredAt: at(0)
    });
    const assessments = await evaluateRiskForEvent(db, tenantContext, eventId, { now: at(0) });

    expect(assessments).toHaveLength(2);
    expect(assessments.map((a) => a.riskType).sort()).toEqual(["critical-severity", "high-temperature"]);
  });

  it("correlated events feed a larger correlation group into scoring/evidence, and re-evaluation updates (not duplicates) the same assessment", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const entityId = "reactor-1";
    const eventIdA = await ingestForRisk(db, tenantContext, { severity: "critical", entityId, occurredAt: at(0) });
    const eventIdB = await ingestForRisk(db, tenantContext, { severity: "critical", entityId, occurredAt: at(1) });

    // Correlate both (Phase 3 engine) before risk evaluation, as the real
    // stream processor pipeline would.
    const recordA = await getEventRecordById(db, tenantContext, eventIdA);
    const recordB = await getEventRecordById(db, tenantContext, eventIdB);
    await correlateEvent(db, tenantContext, recordA!, { windowMinutes: 15 });
    await correlateEvent(db, tenantContext, recordB!, { windowMinutes: 15 });

    const firstPass = await evaluateRiskForEvent(db, tenantContext, eventIdA, { now: at(1) });
    expect(firstPass).toHaveLength(1);
    const riskId = firstPass[0]!.riskId;
    expect(firstPass[0]!.contributingEvents.sort()).toEqual([eventIdA, eventIdB].sort());

    const secondPass = await evaluateRiskForEvent(db, tenantContext, eventIdB, { now: at(2) });
    expect(secondPass).toHaveLength(1);
    expect(secondPass[0]!.riskId).toBe(riskId); // same assessment, not a new one

    const history = await getRiskHistoryList(db, tenantContext, riskId);
    expect(history).toHaveLength(2); // created, then re-affirmed
  });

  it("a higher system criticality raises the resulting score, all else equal", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const standardEventId = await ingestForRisk(db, tenantContext, { severity: "critical", systemId: "standard-system", occurredAt: at(0) });
    const standardAssessment = (await evaluateRiskForEvent(db, tenantContext, standardEventId, { now: at(0) }))[0]!;

    // The system row is only auto-registered on first ingestion (see
    // operational-memory's ingestEvent), so criticality must be set *after*
    // ingesting at least one event for it, not before.
    const criticalEventId = await ingestForRisk(db, tenantContext, { severity: "critical", systemId: "critical-system", occurredAt: at(0) });
    await setSystemCriticality(db, tenantContext.tenantId, "critical-system", "critical");
    const criticalAssessment = (await evaluateRiskForEvent(db, tenantContext, criticalEventId, { now: at(0) }))[0]!;

    expect(criticalAssessment.riskScore).toBeGreaterThan(standardAssessment.riskScore);
  });

  it("never evaluates another tenant's rules against this tenant's event (tenant isolation)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");
    await createRule(db, tenantB, criticalSeverityRule()); // only tenant B has this rule

    const eventId = await ingestForRisk(db, tenantA, { severity: "critical", occurredAt: at(0) });
    const assessments = await evaluateRiskForEvent(db, tenantA, eventId, { now: at(0) });

    expect(assessments).toHaveLength(0);
    const tenantBRules = await listAllRules(db, tenantB);
    expect(tenantBRules).toHaveLength(1);
  });
});
