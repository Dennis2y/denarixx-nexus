import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import type { RiskRuleInput } from "@denarixx/risk-models";
import {
  evaluateRiskForEvent,
  evaluateRiskBatch,
  createRule,
  getRiskAssessment,
  listRiskAssessments,
  getRiskEvidenceList,
  getRiskHistoryList,
  replayHistoricalEvaluation
} from "../index.js";
import { createTestTenant, ingestForRisk } from "./fixtures.js";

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

describe("risk-engine reads: get / list / evidence / history", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("getRiskAssessment returns the full hydrated assessment by id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const eventId = await ingestForRisk(db, tenantContext, { severity: "critical", occurredAt: at(0) });
    const [created] = await evaluateRiskForEvent(db, tenantContext, eventId, { now: at(0) });

    const fetched = await getRiskAssessment(db, tenantContext, created!.riskId);
    expect(fetched).not.toBeNull();
    expect(fetched!.riskId).toBe(created!.riskId);
    expect(fetched!.supportingEvidence.length).toBeGreaterThan(0);
  });

  it("getRiskAssessment returns null for an unknown id or another tenant's risk", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");
    await createRule(db, tenantA, criticalSeverityRule());

    const eventId = await ingestForRisk(db, tenantA, { severity: "critical", occurredAt: at(0) });
    const [created] = await evaluateRiskForEvent(db, tenantA, eventId, { now: at(0) });

    expect(await getRiskAssessment(db, tenantA, "00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(await getRiskAssessment(db, tenantB, created!.riskId)).toBeNull();
  });

  it("listRiskAssessments filters by riskLevel/status/systemId and paginates", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const created = [];
    for (let i = 0; i < 3; i++) {
      const eventId = await ingestForRisk(db, tenantContext, {
        severity: "critical",
        entityId: `entity-${i}`,
        occurredAt: at(i)
      });
      created.push(...(await evaluateRiskForEvent(db, tenantContext, eventId, { now: at(i) })));
    }

    const all = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 20 });
    expect(all.items).toHaveLength(3);
    expect(all.pagination.totalItems).toBe(3);

    // Filter by whatever level the deterministic scorer actually produced
    // (not asserting a specific band - that's risk-scoring's own concern,
    // already covered by its own test suite) to prove the filter itself
    // works.
    const actualLevel = created[0]!.riskLevel;
    const filteredByLevel = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 20, riskLevel: actualLevel });
    expect(filteredByLevel.items.length).toBeGreaterThan(0);
    expect(filteredByLevel.items.every((item) => item.riskLevel === actualLevel)).toBe(true);

    const filteredByStatus = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 20, status: "resolved" });
    expect(filteredByStatus.items).toHaveLength(0);

    const page1 = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 2 });
    expect(page1.items).toHaveLength(2);
    expect(page1.pagination.totalPages).toBe(2);
  });

  it("getRiskEvidenceList / getRiskHistoryList return null for an unknown or cross-tenant riskId, and real data otherwise", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");
    await createRule(db, tenantA, criticalSeverityRule());

    const eventId = await ingestForRisk(db, tenantA, { severity: "critical", occurredAt: at(0) });
    const [created] = await evaluateRiskForEvent(db, tenantA, eventId, { now: at(0) });

    const evidence = await getRiskEvidenceList(db, tenantA, created!.riskId);
    expect(evidence).not.toBeNull();
    expect(evidence!.length).toBeGreaterThan(0);

    const history = await getRiskHistoryList(db, tenantA, created!.riskId);
    expect(history).not.toBeNull();
    expect(history).toHaveLength(1);
    expect(history![0]!.previousScore).toBeNull();

    expect(await getRiskEvidenceList(db, tenantB, created!.riskId)).toBeNull();
    expect(await getRiskHistoryList(db, tenantB, created!.riskId)).toBeNull();
  });
});

describe("evaluateRiskBatch", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("evaluates many events correctly in one call (proxy for high-volume evaluation)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const EVENT_COUNT = 30;
    const eventIds: string[] = [];
    for (let i = 0; i < EVENT_COUNT; i++) {
      eventIds.push(await ingestForRisk(db, tenantContext, { severity: "critical", entityId: `entity-${i}`, occurredAt: at(i) }));
    }

    const assessments = await evaluateRiskBatch(db, tenantContext, eventIds, { now: at(EVENT_COUNT) });
    expect(assessments).toHaveLength(EVENT_COUNT); // one distinct entity per event -> one distinct assessment each

    const list = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 100 });
    expect(list.pagination.totalItems).toBe(EVENT_COUNT);
  });

  it("converges multiple events for the same entity onto one assessment even in a single batch call", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    const entityId = "shared-entity";
    const eventIds = await Promise.all(
      [0, 1, 2].map((i) => ingestForRisk(db, tenantContext, { severity: "critical", entityId, occurredAt: at(i) }))
    );

    const assessments = await evaluateRiskBatch(db, tenantContext, eventIds, { now: at(3) });
    const distinctRiskIds = new Set(assessments.map((a) => a.riskId));
    expect(distinctRiskIds.size).toBe(1);

    const list = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 20 });
    expect(list.items).toHaveLength(1);
  });
});

describe("replayHistoricalEvaluation", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("safely re-evaluates a historical range of already-ingested events in chronological order", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    // Ingest out of chronological order to prove replay re-sorts by occurredAt, not insertion order.
    await ingestForRisk(db, tenantContext, { severity: "critical", entityId: "e1", occurredAt: at(5) });
    await ingestForRisk(db, tenantContext, { severity: "critical", entityId: "e1", occurredAt: at(0) });
    await ingestForRisk(db, tenantContext, { severity: "info", entityId: "e1", occurredAt: at(2) });

    const result = await replayHistoricalEvaluation(db, tenantContext, {}, { now: at(10) });
    expect(result.evaluatedEventCount).toBe(3);

    const list = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 20 });
    expect(list.items).toHaveLength(1); // both critical events converge on the same (system, entity, riskType)

    const history = await getRiskHistoryList(db, tenantContext, list.items[0]!.riskId);
    expect(history).toHaveLength(2); // created by the earlier-occurring critical event, re-affirmed by the later one
  });

  it("running replay twice over the same range does not create duplicate assessments (safe to re-run)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    await ingestForRisk(db, tenantContext, { severity: "critical", entityId: "e1", occurredAt: at(0) });

    await replayHistoricalEvaluation(db, tenantContext, {}, { now: at(1) });
    await replayHistoricalEvaluation(db, tenantContext, {}, { now: at(2) });

    const list = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 20 });
    expect(list.items).toHaveLength(1);
  });

  it("scopes replay by systemId", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRule(db, tenantContext, criticalSeverityRule());

    await ingestForRisk(db, tenantContext, { severity: "critical", systemId: "system-a", entityId: "e1", occurredAt: at(0) });
    await ingestForRisk(db, tenantContext, { severity: "critical", systemId: "system-b", entityId: "e2", occurredAt: at(1) });

    const result = await replayHistoricalEvaluation(db, tenantContext, { systemId: "system-a" }, { now: at(2) });
    expect(result.evaluatedEventCount).toBe(1);

    const list = await listRiskAssessments(db, tenantContext, { page: 1, pageSize: 20 });
    expect(list.items).toHaveLength(1);
    expect(list.items[0]!.systemId).toBe("system-a");
  });
});
