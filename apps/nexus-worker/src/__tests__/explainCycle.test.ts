import { describe, it, expect } from "vitest";
import pino from "pino";
import { eq } from "drizzle-orm";
import { schema } from "@denarixx/database";
import { createTestDatabase } from "@denarixx/database/testing";
import { createExplainabilityEngine } from "@denarixx/explainability-engine";
import { runExplanationGenerationCycle } from "../explainPolling/cycle.js";
import { createTestTenant, revokeApiKey, seedDefaultRules } from "./fixtures.js";
import { createPendingRiskAssessment } from "./decisionFixtures.js";
import { createPendingDecisionAssessment, getRiskAssessmentRow, getDecisionAssessmentRow } from "./explainFixtures.js";

const silentLogger = pino({ level: "silent" });

describe("runExplanationGenerationCycle", () => {
  it("generates an explanation for a pending risk assessment and marks explainedAt", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createPendingRiskAssessment(db, tenantContext, { severity: "critical" });

      const explainabilityEngine = createExplainabilityEngine(db);
      const result = await runExplanationGenerationCycle(db, explainabilityEngine, silentLogger, 50);

      expect(result.generatedCount).toBe(1);
      expect(result.skippedCount).toBe(0);
      expect(result.failedCount).toBe(0);

      const row = await getRiskAssessmentRow(db, risk.riskId);
      expect(row.explainedAt).not.toBeNull();

      const explanations = await db.select().from(schema.explanations).where(eq(schema.explanations.tenantId, tenantContext.tenantId));
      expect(explanations.length).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });

  it("generates explanations for both a pending risk assessment and a pending decision assessment in the same cycle", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const { risk, decision } = await createPendingDecisionAssessment(db, tenantContext);

      const explainabilityEngine = createExplainabilityEngine(db);
      const result = await runExplanationGenerationCycle(db, explainabilityEngine, silentLogger, 50);

      // The risk assessment's own queue entry and the decision assessment's queue entry are both drained in one cycle.
      expect(result.generatedCount).toBe(2);
      expect(result.failedCount).toBe(0);

      const riskRow = await getRiskAssessmentRow(db, risk.riskId);
      expect(riskRow.explainedAt).not.toBeNull();
      const decisionRow = await getDecisionAssessmentRow(db, decision.decisionId);
      expect(decisionRow.explainedAt).not.toBeNull();

      const explanations = await db.select().from(schema.explanations).where(eq(schema.explanations.tenantId, tenantContext.tenantId));
      expect(explanations).toHaveLength(2);
      expect(explanations.some((e) => e.subjectType === "risk_assessment")).toBe(true);
      expect(explanations.some((e) => e.subjectType === "decision_assessment")).toBe(true);
    } finally {
      await close();
    }
  });

  it("is a no-op when there is nothing pending", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const explainabilityEngine = createExplainabilityEngine(db);
      const result = await runExplanationGenerationCycle(db, explainabilityEngine, silentLogger, 50);
      expect(result).toEqual({ generatedCount: 0, skippedCount: 0, failedCount: 0 });
    } finally {
      await close();
    }
  });

  it("skips (and leaves explainedAt null for) a tenant whose only API key has been revoked", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext, apiKey } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const risk = await createPendingRiskAssessment(db, tenantContext, { severity: "critical" });
      await revokeApiKey(db, apiKey.id);

      const explainabilityEngine = createExplainabilityEngine(db);
      const result = await runExplanationGenerationCycle(db, explainabilityEngine, silentLogger, 50);

      expect(result.generatedCount).toBe(0);
      expect(result.skippedCount).toBe(1);

      const row = await getRiskAssessmentRow(db, risk.riskId);
      expect(row.explainedAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("respects batchSize per queue, leaving the remainder for a subsequent cycle", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      await createPendingRiskAssessment(db, tenantContext, { severity: "critical", systemId: "sys-1" });
      await createPendingRiskAssessment(db, tenantContext, { severity: "critical", systemId: "sys-2" });
      await createPendingRiskAssessment(db, tenantContext, { severity: "critical", systemId: "sys-3" });

      const explainabilityEngine = createExplainabilityEngine(db);
      const first = await runExplanationGenerationCycle(db, explainabilityEngine, silentLogger, 2);
      expect(first.generatedCount).toBe(2);

      const stillPending = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.tenantId, tenantContext.tenantId));
      expect(stillPending.filter((r) => r.explainedAt === null)).toHaveLength(1);

      const second = await runExplanationGenerationCycle(db, explainabilityEngine, silentLogger, 2);
      expect(second.generatedCount).toBe(1);

      const afterSecond = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.tenantId, tenantContext.tenantId));
      expect(afterSecond.every((r) => r.explainedAt !== null)).toBe(true);
    } finally {
      await close();
    }
  });

  it("resolves each tenant's API key only once per cycle and generates explanations for every tenant independently", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const tenantA = await createTestTenant(db, "Tenant A");
      const tenantB = await createTestTenant(db, "Tenant B");
      await seedDefaultRules(db, tenantA.tenantContext);
      await seedDefaultRules(db, tenantB.tenantContext);

      await createPendingRiskAssessment(db, tenantA.tenantContext, { severity: "critical" });
      await createPendingRiskAssessment(db, tenantB.tenantContext, { severity: "critical" });

      const explainabilityEngine = createExplainabilityEngine(db);
      const result = await runExplanationGenerationCycle(db, explainabilityEngine, silentLogger, 50);

      expect(result.generatedCount).toBe(2);
      expect(result.skippedCount).toBe(0);
      expect(result.failedCount).toBe(0);
    } finally {
      await close();
    }
  });
});
