import { describe, it, expect } from "vitest";
import pino from "pino";
import { eq } from "drizzle-orm";
import { schema } from "@denarixx/database";
import { createTestDatabase } from "@denarixx/database/testing";
import { createDecisionEngine } from "@denarixx/decision-engine";
import { runDecisionEvaluationCycle } from "../decisionPolling/cycle.js";
import { createTestTenant, revokeApiKey, seedDefaultRules } from "./fixtures.js";
import { createPendingRiskAssessment, seedBlockEverythingPolicy, getRiskAssessmentRow } from "./decisionFixtures.js";

const silentLogger = pino({ level: "silent" });

describe("runDecisionEvaluationCycle", () => {
  it("evaluates a pending risk assessment, marks decisionEvaluatedAt, and persists a decision assessment", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createPendingRiskAssessment(db, tenantContext, { severity: "critical" });

      const decisionEngine = createDecisionEngine(db);
      const result = await runDecisionEvaluationCycle(db, decisionEngine, silentLogger, 50);

      expect(result.evaluatedCount).toBe(1);
      expect(result.skippedCount).toBe(0);
      expect(result.failedCount).toBe(0);

      const row = await getRiskAssessmentRow(db, risk.riskId);
      expect(row.decisionEvaluatedAt).not.toBeNull();

      const decisions = await db.select().from(schema.decisionAssessments).where(eq(schema.decisionAssessments.tenantId, tenantContext.tenantId));
      expect(decisions.length).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });

  it("is a no-op when there are no pending risk assessments", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const decisionEngine = createDecisionEngine(db);
      const result = await runDecisionEvaluationCycle(db, decisionEngine, silentLogger, 50);
      expect(result).toEqual({ evaluatedCount: 0, skippedCount: 0, failedCount: 0 });
    } finally {
      await close();
    }
  });

  it("skips (and leaves decisionEvaluatedAt null for) a tenant whose only API key has been revoked", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext, apiKey } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createPendingRiskAssessment(db, tenantContext, { severity: "critical" });
      await revokeApiKey(db, apiKey.id);

      const decisionEngine = createDecisionEngine(db);
      const result = await runDecisionEvaluationCycle(db, decisionEngine, silentLogger, 50);

      expect(result.evaluatedCount).toBe(0);
      expect(result.skippedCount).toBe(1);

      const row = await getRiskAssessmentRow(db, risk.riskId);
      expect(row.decisionEvaluatedAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("resolves each tenant's API key only once per cycle and evaluates every tenant's risk assessments independently", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const tenantA = await createTestTenant(db, "Tenant A");
      const tenantB = await createTestTenant(db, "Tenant B");
      await seedDefaultRules(db, tenantA.tenantContext);
      await seedDefaultRules(db, tenantB.tenantContext);

      await createPendingRiskAssessment(db, tenantA.tenantContext, { severity: "critical" });
      await createPendingRiskAssessment(db, tenantA.tenantContext, { severity: "critical", systemId: "other-system" });
      await createPendingRiskAssessment(db, tenantB.tenantContext, { severity: "critical" });

      const decisionEngine = createDecisionEngine(db);
      const result = await runDecisionEvaluationCycle(db, decisionEngine, silentLogger, 50);

      expect(result.evaluatedCount).toBe(3);
      expect(result.skippedCount).toBe(0);
      expect(result.failedCount).toBe(0);
    } finally {
      await close();
    }
  });

  it("respects batchSize, leaving the remainder for a subsequent cycle", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      await createPendingRiskAssessment(db, tenantContext, { severity: "critical", systemId: "sys-1" });
      await createPendingRiskAssessment(db, tenantContext, { severity: "critical", systemId: "sys-2" });
      await createPendingRiskAssessment(db, tenantContext, { severity: "critical", systemId: "sys-3" });

      const decisionEngine = createDecisionEngine(db);
      const first = await runDecisionEvaluationCycle(db, decisionEngine, silentLogger, 2);
      expect(first.evaluatedCount).toBe(2);

      const stillPending = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.tenantId, tenantContext.tenantId));
      expect(stillPending.filter((r) => r.decisionEvaluatedAt === null)).toHaveLength(1);

      const second = await runDecisionEvaluationCycle(db, decisionEngine, silentLogger, 2);
      expect(second.evaluatedCount).toBe(1);

      const afterSecond = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.tenantId, tenantContext.tenantId));
      expect(afterSecond.every((r) => r.decisionEvaluatedAt !== null)).toBe(true);
    } finally {
      await close();
    }
  });

  it("isolates a per-tenant evaluation failure - a tenant whose policies block every candidate does not block another tenant's risk assessment in the same batch", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const broken = await createTestTenant(db, "Broken Tenant");
      const healthy = await createTestTenant(db, "Healthy Tenant");
      await seedDefaultRules(db, broken.tenantContext);
      await seedDefaultRules(db, healthy.tenantContext);
      await seedBlockEverythingPolicy(db, broken.tenantContext);

      const brokenRisk = await createPendingRiskAssessment(db, broken.tenantContext, { severity: "critical" });
      const healthyRisk = await createPendingRiskAssessment(db, healthy.tenantContext, { severity: "critical" });

      const decisionEngine = createDecisionEngine(db);
      const result = await runDecisionEvaluationCycle(db, decisionEngine, silentLogger, 50);

      expect(result.failedCount).toBe(1);
      expect(result.evaluatedCount).toBe(1);

      const brokenRow = await getRiskAssessmentRow(db, brokenRisk.riskId);
      expect(brokenRow.decisionEvaluatedAt).toBeNull();

      const healthyRow = await getRiskAssessmentRow(db, healthyRisk.riskId);
      expect(healthyRow.decisionEvaluatedAt).not.toBeNull();
    } finally {
      await close();
    }
  });
});
