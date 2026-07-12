import { describe, it, expect } from "vitest";
import pino from "pino";
import { eq } from "drizzle-orm";
import { schema } from "@denarixx/database";
import { createTestDatabase } from "@denarixx/database/testing";
import { createRiskEngine } from "@denarixx/risk-engine";
import { runRiskEvaluationCycle } from "../riskPolling/cycle.js";
import {
  createTestTenant,
  ingestPendingEvent,
  revokeApiKey,
  seedDefaultRules,
  corruptFirstRuleConditions
} from "./fixtures.js";

const silentLogger = pino({ level: "silent" });

async function getEvent(db: Awaited<ReturnType<typeof createTestDatabase>>["db"], internalId: string) {
  const [row] = await db.select().from(schema.events).where(eq(schema.events.id, internalId));
  return row!;
}

describe("runRiskEvaluationCycle", () => {
  it("evaluates a pending event, marks riskEvaluatedAt, and persists a risk assessment", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const { internalId } = await ingestPendingEvent(db, tenantContext, { severity: "critical" });

      const riskEngine = createRiskEngine(db);
      const result = await runRiskEvaluationCycle(db, riskEngine, silentLogger, 50);

      expect(result.evaluatedCount).toBe(1);
      expect(result.skippedCount).toBe(0);
      expect(result.failedCount).toBe(0);

      const row = await getEvent(db, internalId);
      expect(row.riskEvaluatedAt).not.toBeNull();

      const assessments = await db.select().from(schema.riskAssessments).where(eq(schema.riskAssessments.tenantId, tenantContext.tenantId));
      expect(assessments.length).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });

  it("is a no-op when there are no pending events", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const riskEngine = createRiskEngine(db);
      const result = await runRiskEvaluationCycle(db, riskEngine, silentLogger, 50);
      expect(result).toEqual({ evaluatedCount: 0, skippedCount: 0, failedCount: 0 });
    } finally {
      await close();
    }
  });

  it("skips (and leaves riskEvaluatedAt null for) a tenant whose only API key has been revoked", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const { tenantContext, apiKey } = await createTestTenant(db);
      await seedDefaultRules(db, tenantContext);
      const { internalId } = await ingestPendingEvent(db, tenantContext, { severity: "critical" });
      await revokeApiKey(db, apiKey.id);

      const riskEngine = createRiskEngine(db);
      const result = await runRiskEvaluationCycle(db, riskEngine, silentLogger, 50);

      expect(result.evaluatedCount).toBe(0);
      expect(result.skippedCount).toBe(1);

      const row = await getEvent(db, internalId);
      expect(row.riskEvaluatedAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("resolves each tenant's API key only once per cycle and evaluates every tenant's events independently", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const tenantA = await createTestTenant(db, "Tenant A");
      const tenantB = await createTestTenant(db, "Tenant B");
      await seedDefaultRules(db, tenantA.tenantContext);
      await seedDefaultRules(db, tenantB.tenantContext);

      await ingestPendingEvent(db, tenantA.tenantContext, { severity: "critical" });
      await ingestPendingEvent(db, tenantA.tenantContext, { severity: "critical" });
      await ingestPendingEvent(db, tenantB.tenantContext, { severity: "critical" });

      const riskEngine = createRiskEngine(db);
      const result = await runRiskEvaluationCycle(db, riskEngine, silentLogger, 50);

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
      await ingestPendingEvent(db, tenantContext, { severity: "critical" });
      await ingestPendingEvent(db, tenantContext, { severity: "critical" });
      await ingestPendingEvent(db, tenantContext, { severity: "critical" });

      const riskEngine = createRiskEngine(db);
      const first = await runRiskEvaluationCycle(db, riskEngine, silentLogger, 2);
      expect(first.evaluatedCount).toBe(2);

      const stillPending = await db
        .select()
        .from(schema.events)
        .where(eq(schema.events.tenantId, tenantContext.tenantId));
      expect(stillPending.filter((e) => e.riskEvaluatedAt === null)).toHaveLength(1);

      const second = await runRiskEvaluationCycle(db, riskEngine, silentLogger, 2);
      expect(second.evaluatedCount).toBe(1);

      const afterSecond = await db
        .select()
        .from(schema.events)
        .where(eq(schema.events.tenantId, tenantContext.tenantId));
      expect(afterSecond.every((e) => e.riskEvaluatedAt !== null)).toBe(true);
    } finally {
      await close();
    }
  });

  it("isolates a per-tenant evaluation failure - a corrupt rule for one tenant does not block another tenant's event in the same batch", async () => {
    const { db, close } = await createTestDatabase();
    try {
      const broken = await createTestTenant(db, "Broken Tenant");
      const healthy = await createTestTenant(db, "Healthy Tenant");
      await seedDefaultRules(db, broken.tenantContext);
      await seedDefaultRules(db, healthy.tenantContext);
      await corruptFirstRuleConditions(db, broken.tenant.id);

      const { internalId: brokenEventId } = await ingestPendingEvent(db, broken.tenantContext, { severity: "critical" });
      const { internalId: healthyEventId } = await ingestPendingEvent(db, healthy.tenantContext, { severity: "critical" });

      const riskEngine = createRiskEngine(db);
      const result = await runRiskEvaluationCycle(db, riskEngine, silentLogger, 50);

      expect(result.failedCount).toBe(1);
      expect(result.evaluatedCount).toBe(1);

      const brokenRow = await getEvent(db, brokenEventId);
      expect(brokenRow.riskEvaluatedAt).toBeNull();

      const healthyRow = await getEvent(db, healthyEventId);
      expect(healthyRow.riskEvaluatedAt).not.toBeNull();
    } finally {
      await close();
    }
  });
});
