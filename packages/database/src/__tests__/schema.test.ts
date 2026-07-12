import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "../testing.js";
import { tenants, systems, events, evidence, riskAssessments, decisionAssessments, decisionOptions } from "../schema/index.js";
import { eq } from "drizzle-orm";

describe("database schema (against PGlite, running the real migrations)", () => {
  let cleanup: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("applies migrations and allows a full tenant -> system -> event -> evidence write", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db
      .insert(tenants)
      .values({ name: "Acme Ops", slug: "acme-ops" })
      .returning();
    expect(tenant?.id).toBeTruthy();

    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "checkout-api", edition: "software-operations" })
      .returning();
    expect(system?.id).toBeTruthy();

    const [event] = await db
      .insert(events)
      .values({
        tenantId: tenant!.id,
        systemRecordId: system!.id,
        eventId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        systemId: "checkout-api",
        source: "github-actions",
        edition: "software-operations",
        eventType: "deployment.completed",
        occurredAt: new Date(),
        receivedAt: new Date(),
        severity: "info",
        title: "Deployment completed",
        description: "no errors",
        payload: { version: "1.8.4" },
        tags: ["deployment"]
      })
      .returning();
    expect(event?.id).toBeTruthy();

    await db.insert(evidence).values({
      eventId: event!.id,
      evidenceId: "ev-1",
      tenantId: tenant!.id,
      type: "log",
      source: "app-logs",
      summary: "deployment log line",
      timestamp: new Date(),
      reliabilityScore: 0.9
    });

    const storedEvidence = await db.select().from(evidence).where(eq(evidence.eventId, event!.id));
    expect(storedEvidence).toHaveLength(1);
    expect(storedEvidence[0]?.reliabilityScore).toBeCloseTo(0.9);
  });

  it("enforces the (tenantId, eventId) uniqueness constraint that backs idempotency", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-uniq" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "sys-1", edition: "software-operations" })
      .returning();

    const eventRow = {
      tenantId: tenant!.id,
      systemRecordId: system!.id,
      eventId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      systemId: "sys-1",
      source: "test",
      edition: "software-operations",
      eventType: "deployment.completed",
      occurredAt: new Date(),
      receivedAt: new Date(),
      severity: "info" as const,
      title: "first",
      description: "first",
      payload: {},
      tags: []
    };

    await db.insert(events).values(eventRow);
    await expect(db.insert(events).values(eventRow)).rejects.toThrow();
  });

  it("rejects an evidence row referencing a non-existent event (FK integrity)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    await expect(
      db.insert(evidence).values({
        eventId: "00000000-0000-0000-0000-000000000000",
        evidenceId: "ev-orphan",
        tenantId: "00000000-0000-0000-0000-000000000000",
        type: "log",
        source: "x",
        summary: "orphan evidence",
        timestamp: new Date(),
        reliabilityScore: 0.5
      })
    ).rejects.toThrow();
  });

  it("applies the Phase 5 decision tables' migrations and allows a full risk assessment -> decision assessment -> decision option write", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "Acme Ops", slug: "acme-ops-decision" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "reactor-control", edition: "software-operations" })
      .returning();

    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "HIGH",
        riskScore: 70,
        confidence: 0.8,
        summary: "test risk summary",
        recommendation: "test risk recommendation",
        reasoningTrace: []
      })
      .returning();
    expect(risk?.id).toBeTruthy();

    const [decision] = await db
      .insert(decisionAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskAssessmentId: risk!.id,
        decisionType: "Restart",
        decisionScore: 65,
        confidence: 0.7,
        priority: "HIGH",
        recommendedAction: { decisionType: "Restart" },
        alternativeActions: [],
        reasoningTrace: [],
        supportingEvidence: [],
        tradeOffAnalysis: [],
        estimatedImpact: "Service restored within minutes",
        estimatedCost: 0.2,
        estimatedBenefit: 0.8,
        estimatedRiskReduction: 0.6,
        requiredApprovals: [],
        rollbackStrategy: "Revert to previous known-good state",
        executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: 5, notes: "" }
      })
      .returning();
    expect(decision?.id).toBeTruthy();

    await db.insert(decisionOptions).values({
      decisionId: decision!.id,
      tenantId: tenant!.id,
      decisionType: "Restart",
      description: "Restart the affected service",
      pros: ["Fast", "Low cost"],
      cons: ["Brief downtime"],
      estimatedImpact: "Service restored within minutes",
      estimatedCost: 0.2,
      estimatedBenefit: 0.8,
      estimatedRiskReduction: 0.6,
      policyCompliant: true,
      requiredApprovals: [],
      rankScore: 90,
      rank: 1,
      isRecommended: true
    });

    const storedOptions = await db.select().from(decisionOptions).where(eq(decisionOptions.decisionId, decision!.id));
    expect(storedOptions).toHaveLength(1);
    expect(storedOptions[0]?.isRecommended).toBe(true);
  });

  it("enforces the (tenantId, riskAssessmentId) uniqueness constraint on decision_assessments", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-decision-uniq" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "sys-1", edition: "software-operations" })
      .returning();
    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "MEDIUM",
        riskScore: 50,
        confidence: 0.6,
        summary: "s",
        recommendation: "r",
        reasoningTrace: []
      })
      .returning();

    const decisionRow = {
      tenantId: tenant!.id,
      systemId: system!.systemKey,
      riskAssessmentId: risk!.id,
      decisionType: "Monitor",
      decisionScore: 10,
      confidence: 0.5,
      priority: "LOW" as const,
      recommendedAction: {},
      alternativeActions: [],
      reasoningTrace: [],
      supportingEvidence: [],
      tradeOffAnalysis: [],
      estimatedImpact: "none",
      estimatedCost: 0,
      estimatedBenefit: 0,
      estimatedRiskReduction: 0,
      requiredApprovals: [],
      rollbackStrategy: "n/a",
      executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: null, notes: "" }
    };

    await db.insert(decisionAssessments).values(decisionRow);
    await expect(db.insert(decisionAssessments).values(decisionRow)).rejects.toThrow();
  });

  it("rejects a decision_assessments row referencing a non-existent risk assessment (FK integrity)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-decision-fk" }).returning();

    await expect(
      db.insert(decisionAssessments).values({
        tenantId: tenant!.id,
        systemId: "sys-1",
        riskAssessmentId: "00000000-0000-0000-0000-000000000000",
        decisionType: "Monitor",
        decisionScore: 10,
        confidence: 0.5,
        priority: "LOW",
        recommendedAction: {},
        alternativeActions: [],
        reasoningTrace: [],
        supportingEvidence: [],
        tradeOffAnalysis: [],
        estimatedImpact: "none",
        estimatedCost: 0,
        estimatedBenefit: 0,
        estimatedRiskReduction: 0,
        requiredApprovals: [],
        rollbackStrategy: "n/a",
        executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: null, notes: "" }
      })
    ).rejects.toThrow();
  });
});
