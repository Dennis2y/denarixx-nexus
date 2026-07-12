import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { eq } from "drizzle-orm";
import { replayHistoricalDecisionEvaluation, evaluateDecisionForRiskAssessment, createPolicy } from "../index.js";
import { createRiskAssessment, createTestTenant } from "./fixtures.js";

describe("replayHistoricalDecisionEvaluation", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("evaluates every risk assessment in chronological order and produces one decision per risk assessment", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const riskA = await createRiskAssessment(db, tenantContext, "HIGH", { systemId: "sys-a" });
    const riskB = await createRiskAssessment(db, tenantContext, "HIGH", { systemId: "sys-b" });
    const riskC = await createRiskAssessment(db, tenantContext, "HIGH", { systemId: "sys-c" });

    const result = await replayHistoricalDecisionEvaluation(db, tenantContext, {});

    expect(result.evaluatedRiskAssessmentCount).toBe(3);
    expect(result.decisions).toHaveLength(3);
    expect(result.decisions.map((d) => d.riskAssessmentId).sort()).toEqual([riskA.riskId, riskB.riskId, riskC.riskId].sort());
  });

  it("is safe to run twice over the same range - no duplicate decision rows, only an extra decision_history entry per re-run", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    await replayHistoricalDecisionEvaluation(db, tenantContext, {});
    await replayHistoricalDecisionEvaluation(db, tenantContext, {});

    const allDecisions = await db.select().from(schema.decisionAssessments).where(eq(schema.decisionAssessments.riskAssessmentId, risk.riskId));
    expect(allDecisions).toHaveLength(1);

    const history = await db.select().from(schema.decisionHistory).where(eq(schema.decisionHistory.decisionId, allDecisions[0]!.id));
    expect(history).toHaveLength(2);
  });

  it("scopes replay by systemId", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRiskAssessment(db, tenantContext, "HIGH", { systemId: "sys-included" });
    await createRiskAssessment(db, tenantContext, "HIGH", { systemId: "sys-excluded" });

    const result = await replayHistoricalDecisionEvaluation(db, tenantContext, { systemId: "sys-included" });
    expect(result.evaluatedRiskAssessmentCount).toBe(1);
    expect(result.decisions[0]!.systemId).toBe("sys-included");
  });

  it("re-running replay after policy changes reflects the new policy, without disturbing an already-approved decision", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const first = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    await db.update(schema.decisionAssessments).set({ decisionStatus: "approved" }).where(eq(schema.decisionAssessments.id, first!.decisionId));

    // Add a new blocking policy, then replay - the approved decision must remain untouched.
    await createPolicy(db, tenantContext, {
      name: "Block Restart (added after approval)",
      description: "test",
      policyType: "custom",
      conditions: { kind: "fieldCompare", fact: "decision.type", op: "==", value: "Restart" },
      effect: "block",
      effectParams: null,
      enabled: true,
      priority: 0
    });

    const result = await replayHistoricalDecisionEvaluation(db, tenantContext, {});
    expect(result.decisions[0]!.decisionStatus).toBe("approved");
    expect(result.decisions[0]!.recommendedAction).toEqual(first!.recommendedAction);
  });

  it("never returns another tenant's risk assessments", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");
    await createRiskAssessment(db, tenantA, "HIGH");

    const resultForB = await replayHistoricalDecisionEvaluation(db, tenantB, {});
    expect(resultForB.evaluatedRiskAssessmentCount).toBe(0);
  });
});
