import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { eq } from "drizzle-orm";
import {
  createTrustEngine,
  generateTrustAssessmentForRiskAssessment,
  generateTrustAssessmentForDecisionAssessment,
  getTrustAssessment,
  getTrustAssessmentBySubject,
  listTrustAssessments,
  getTrustFactorsList,
  getTrustConflictsList,
  gatherContextForRiskAssessment,
  replayTrustAssessment
} from "../index.js";
import { DEFAULT_TRUST_TENANT_CONFIG } from "@denarixx/trust-models";
import { createRiskAssessment, createDecisionAssessment, createExplanationForRisk, createExplanationForDecision, createTestTenant } from "./fixtures.js";

describe("generateTrustAssessmentForRiskAssessment", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns null for an unknown risk assessment id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const result = await generateTrustAssessmentForRiskAssessment(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(result).toBeNull();
  });

  it("returns null when the risk assessment exists but has no explanation yet (Phase 6 must run first)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);

    const result = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);
    expect(result).toBeNull();
  });

  it("produces a fully-populated trust assessment once an explanation exists", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);

    const assessment = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);
    expect(assessment).not.toBeNull();
    expect(assessment!.subjectType).toBe("risk_assessment");
    expect(assessment!.riskAssessmentId).toBe(risk.riskId);
    expect(assessment!.decisionAssessmentId).toBeNull();
    expect(assessment!.factors).toHaveLength(5);
    expect(new Set(assessment!.factors.map((f) => f.dimension)).size).toBe(5);
    expect(assessment!.trustScore).toBeGreaterThanOrEqual(0);
    expect(assessment!.trustScore).toBeLessThanOrEqual(1);
    expect(assessment!.summary.length).toBeGreaterThan(0);

    const updatedRisk = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.id, risk.riskId));
    expect(updatedRisk[0]?.trustedAt).not.toBeNull();
  });

  it("re-evaluating the same risk assessment upserts in place (same trustId, one row)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);

    const first = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);
    const second = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);
    expect(second!.trustId).toBe(first!.trustId);

    const rows = await db.select().from(schema.trustAssessments).where(eq(schema.trustAssessments.subjectId, risk.riskId));
    expect(rows).toHaveLength(1);
  });

  it("persists trust_factors and trust_conflicts as real rows", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);

    const assessment = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);

    const factorRows = await db.select().from(schema.trustFactors).where(eq(schema.trustFactors.trustAssessmentId, assessment!.trustId));
    const conflictRows = await db
      .select()
      .from(schema.trustConflicts)
      .where(eq(schema.trustConflicts.trustAssessmentId, assessment!.trustId));

    expect(factorRows.length).toBe(assessment!.factors.length);
    expect(conflictRows.length).toBe(assessment!.conflicts.length);
  });

  it("enforces tenant isolation on reads", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");
    const risk = await createRiskAssessment(db, tenantA);
    await createExplanationForRisk(db, tenantA, risk);

    const asOwner = await generateTrustAssessmentForRiskAssessment(db, tenantA, risk.riskId);
    expect(asOwner).not.toBeNull();

    const asOther = await generateTrustAssessmentForRiskAssessment(db, tenantB, risk.riskId);
    expect(asOther).toBeNull();
  });
});

describe("generateTrustAssessmentForDecisionAssessment", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns null for an unknown decision assessment id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const result = await generateTrustAssessmentForDecisionAssessment(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(result).toBeNull();
  });

  it("produces a trust assessment covering the decision's own evidence/conflicts once explained", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    const decision = await createDecisionAssessment(db, tenantContext, risk);
    await createExplanationForDecision(db, tenantContext, decision);

    const assessment = await generateTrustAssessmentForDecisionAssessment(db, tenantContext, decision.decisionId);
    expect(assessment).not.toBeNull();
    expect(assessment!.subjectType).toBe("decision_assessment");
    expect(assessment!.decisionAssessmentId).toBe(decision.decisionId);
    expect(assessment!.riskAssessmentId).toBe(risk.riskId);

    const updatedDecision = await db.select().from(schema.decisionAssessments).where(eq(schema.decisionAssessments.id, decision.decisionId));
    expect(updatedDecision[0]?.trustedAt).not.toBeNull();
  });
});

describe("read functions", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("getTrustAssessment / getTrustAssessmentBySubject return the same assessment", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);
    const generated = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);

    const byId = await getTrustAssessment(db, tenantContext, generated!.trustId);
    const bySubject = await getTrustAssessmentBySubject(db, tenantContext, "risk_assessment", risk.riskId);
    expect(byId?.trustId).toBe(generated!.trustId);
    expect(bySubject?.trustId).toBe(generated!.trustId);
  });

  it("listTrustAssessments paginates and filters by subjectType", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const riskA = await createRiskAssessment(db, tenantContext, { systemId: "system-a" });
    const riskB = await createRiskAssessment(db, tenantContext, { systemId: "system-b" });
    await createExplanationForRisk(db, tenantContext, riskA);
    await createExplanationForRisk(db, tenantContext, riskB);
    await generateTrustAssessmentForRiskAssessment(db, tenantContext, riskA.riskId);
    await generateTrustAssessmentForRiskAssessment(db, tenantContext, riskB.riskId);

    const result = await listTrustAssessments(db, tenantContext, { page: 1, pageSize: 10, subjectType: "risk_assessment" });
    expect(result.items.length).toBe(2);
    expect(result.pagination.totalItems).toBe(2);
  });

  it("getTrustFactorsList / getTrustConflictsList return null for an unknown trust assessment and populated arrays for a known one", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);
    const assessment = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);

    expect(await getTrustFactorsList(db, tenantContext, "00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(await getTrustConflictsList(db, tenantContext, "00000000-0000-0000-0000-000000000000")).toBeNull();

    const factors = await getTrustFactorsList(db, tenantContext, assessment!.trustId);
    expect(factors).toHaveLength(5);

    const conflicts = await getTrustConflictsList(db, tenantContext, assessment!.trustId);
    expect(conflicts!.length).toBe(assessment!.conflicts.length);
  });
});

describe("replayTrustAssessment", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("produces byte-identical output for the same context, asOf timestamp, and config (no persistence)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);
    const context = await gatherContextForRiskAssessment(db, tenantContext, risk.riskId);

    const config = { tenantId: tenantContext.tenantId, ...DEFAULT_TRUST_TENANT_CONFIG };
    const asOf = "2026-01-01T00:00:00.000Z";
    const first = replayTrustAssessment(context!, "trust-fixed-id", asOf, config);
    const second = replayTrustAssessment(context!, "trust-fixed-id", asOf, config);
    expect(first).toEqual(second);

    const rows = await db.select().from(schema.trustAssessments).where(eq(schema.trustAssessments.subjectId, risk.riskId));
    expect(rows).toHaveLength(0);
  });
});

describe("createTrustEngine", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("factory produces the same result as calling the underlying functions directly", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);
    const engine = createTrustEngine(db);

    const viaEngine = await engine.generateTrustAssessmentForRiskAssessment(tenantContext, risk.riskId);
    const viaDirect = await getTrustAssessmentBySubject(db, tenantContext, "risk_assessment", risk.riskId);
    expect(viaEngine!.trustId).toBe(viaDirect!.trustId);
  });
});
