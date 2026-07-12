import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { simulateAndPersistDecision, evaluateDecisionForRiskAssessment } from "../index.js";
import { createRiskAssessment, createTestTenant } from "./fixtures.js";

describe("simulateAndPersistDecision", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns null for an unknown risk assessment id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const result = await simulateAndPersistDecision(db, tenantContext, {
      riskAssessmentId: "00000000-0000-0000-0000-000000000000",
      decisionType: "Restart"
    });
    expect(result).toBeNull();
  });

  it("simulates and persists a deterministic outcome for a real risk assessment", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const result = await simulateAndPersistDecision(db, tenantContext, {
      riskAssessmentId: risk.riskId,
      decisionType: "Restart"
    });

    expect(result).not.toBeNull();
    expect(result!.riskAssessmentId).toBe(risk.riskId);
    expect(result!.decisionType).toBe("Restart");
    expect(result!.simulationId).toBeTruthy();
    expect(result!.tenantId).toBe(tenantContext.tenantId);
    expect(result!.decisionId).toBeNull();
    expect(result!.assumptions.length).toBeGreaterThan(0);
    expect(result!.estimatedRiskReduction).toBeGreaterThanOrEqual(0);
    expect(result!.estimatedRiskReduction).toBeLessThanOrEqual(1);
  });

  it("running the same simulation twice produces the same expectedOutcome/estimates (determinism), even though simulationId differs", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const first = await simulateAndPersistDecision(db, tenantContext, { riskAssessmentId: risk.riskId, decisionType: "Shutdown" });
    const second = await simulateAndPersistDecision(db, tenantContext, { riskAssessmentId: risk.riskId, decisionType: "Shutdown" });

    expect(first!.simulationId).not.toBe(second!.simulationId);
    expect(first!.expectedOutcome).toBe(second!.expectedOutcome);
    expect(first!.estimatedRiskReduction).toBe(second!.estimatedRiskReduction);
    expect(first!.estimatedOperationalImpact).toBe(second!.estimatedOperationalImpact);
  });

  it("carries an explicit decisionId through when given one that references a real decision (decision_simulations.decision_id is a real FK)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    const result = await simulateAndPersistDecision(db, tenantContext, {
      riskAssessmentId: risk.riskId,
      decisionType: "Isolate",
      decisionId: decision!.decisionId
    });
    expect(result!.decisionId).toBe(decision!.decisionId);
  });
});
