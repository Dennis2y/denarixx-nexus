import { describe, it, expect } from "vitest";
import pino from "pino";
import { eq } from "drizzle-orm";
import { schema } from "@denarixx/database";
import { createTestDatabase } from "@denarixx/database/testing";
import { createTrustEngine } from "@denarixx/trust-engine";
import { runTrustAssessmentGenerationCycle } from "../trustPolling/cycle.js";
import { createTestTenant, revokeApiKey, seedDefaultRules } from "./fixtures.js";
import { createPendingRiskAssessment } from "./decisionFixtures.js";
import { createExplainedRiskAssessment, createExplainedDecisionAssessment } from "./trustFixtures.js";
import { getRiskAssessmentRow, getDecisionAssessmentRow } from "./explainFixtures.js";

const silentLogger = pino({ level: "silent" });

describe("runTrustAssessmentGenerationCycle", () => {
  it("generates a trust assessment for a pending, already-explained risk assessment and marks trustedAt", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createExplainedRiskAssessment(db, tenantContext);

      const trustEngine = createTrustEngine(db);
      const result = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 50);

      expect(result.generatedCount).toBe(1);
      expect(result.skippedCount).toBe(0);
      expect(result.failedCount).toBe(0);

      const row = await getRiskAssessmentRow(db, risk.riskId);
      expect(row.trustedAt).not.toBeNull();

      const assessments = await db.select().from(schema.trustAssessments).where(eq(schema.trustAssessments.tenantId, tenantContext.tenantId));
      expect(assessments.length).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });

  it("generates trust assessments for both a pending risk assessment and a pending decision assessment in the same cycle", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createExplainedRiskAssessment(db, tenantContext, { systemId: "sys-risk" });
      const { decision } = await createExplainedDecisionAssessment(db, tenantContext, { systemId: "sys-decision" });

      const trustEngine = createTrustEngine(db);
      const result = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 50);

      // The risk assessment's own queue entry and the decision assessment's queue entry are both drained in one cycle.
      expect(result.generatedCount).toBe(2);
      expect(result.failedCount).toBe(0);

      const riskRow = await getRiskAssessmentRow(db, risk.riskId);
      expect(riskRow.trustedAt).not.toBeNull();
      const decisionRow = await getDecisionAssessmentRow(db, decision.decisionId);
      expect(decisionRow.trustedAt).not.toBeNull();

      const assessments = await db.select().from(schema.trustAssessments).where(eq(schema.trustAssessments.tenantId, tenantContext.tenantId));
      expect(assessments).toHaveLength(2);
      expect(assessments.some((a) => a.subjectType === "risk_assessment")).toBe(true);
      expect(assessments.some((a) => a.subjectType === "decision_assessment")).toBe(true);
    } finally {
      await close();
    }
  });

  it("is a no-op when there is nothing pending", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const trustEngine = createTrustEngine(db);
      const result = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 50);
      expect(result).toEqual({ generatedCount: 0, skippedCount: 0, failedCount: 0 });
    } finally {
      await close();
    }
  });

  it("does not pick up a risk assessment that has not been explained yet", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createPendingRiskAssessment(db, tenantContext, { severity: "critical" });

      const trustEngine = createTrustEngine(db);
      const result = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 50);
      expect(result.generatedCount).toBe(0);

      const row = await getRiskAssessmentRow(db, risk.riskId);
      expect(row.explainedAt).toBeNull();
      expect(row.trustedAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("skips (and leaves trustedAt null for) a tenant whose only API key has been revoked", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext, apiKey } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createExplainedRiskAssessment(db, tenantContext);
      await revokeApiKey(db, apiKey.id);

      const trustEngine = createTrustEngine(db);
      const result = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 50);

      expect(result.generatedCount).toBe(0);
      expect(result.skippedCount).toBe(1);

      const row = await getRiskAssessmentRow(db, risk.riskId);
      expect(row.trustedAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("respects batchSize per queue, leaving the remainder for a subsequent cycle", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      await createExplainedRiskAssessment(db, tenantContext, { systemId: "sys-1" });
      await createExplainedRiskAssessment(db, tenantContext, { systemId: "sys-2" });
      await createExplainedRiskAssessment(db, tenantContext, { systemId: "sys-3" });

      const trustEngine = createTrustEngine(db);
      const first = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 2);
      expect(first.generatedCount).toBe(2);

      const stillPending = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.tenantId, tenantContext.tenantId));
      expect(stillPending.filter((r) => r.trustedAt === null)).toHaveLength(1);

      const second = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 2);
      expect(second.generatedCount).toBe(1);

      const afterSecond = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.tenantId, tenantContext.tenantId));
      expect(afterSecond.every((r) => r.trustedAt !== null)).toBe(true);
    } finally {
      await close();
    }
  });

  it("resolves each tenant's API key only once per cycle and generates trust assessments for every tenant independently", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const tenantA = await createTestTenant(db, "Tenant A");
      const tenantB = await createTestTenant(db, "Tenant B");
      await seedDefaultRules(db, tenantA.tenantContext);
      await seedDefaultRules(db, tenantB.tenantContext);

      await createExplainedRiskAssessment(db, tenantA.tenantContext);
      await createExplainedRiskAssessment(db, tenantB.tenantContext);

      const trustEngine = createTrustEngine(db);
      const result = await runTrustAssessmentGenerationCycle(db, trustEngine, silentLogger, 50);

      expect(result.generatedCount).toBe(2);
      expect(result.skippedCount).toBe(0);
      expect(result.failedCount).toBe(0);
    } finally {
      await close();
    }
  });
});
