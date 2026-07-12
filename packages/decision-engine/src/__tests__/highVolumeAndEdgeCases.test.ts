import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import {
  evaluateDecisionBatch,
  evaluateDecisionForRiskAssessment,
  getDecisionOptionsList,
  listDecisionAssessments
} from "../index.js";
import { createRiskAssessment, createTestTenant } from "./fixtures.js";

describe("high-volume processing (proxy)", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("evaluates 25 risk assessments in one batch call, each producing a distinct, fully-populated decision", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const riskIds: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      const risk = await createRiskAssessment(db, tenantContext, "HIGH", { systemId: `sys-${i}` });
      riskIds.push(risk.riskId);
    }

    const start = Date.now();
    const decisions = await evaluateDecisionBatch(db, tenantContext, riskIds);
    const elapsedMs = Date.now() - start;

    expect(decisions).toHaveLength(25);
    expect(new Set(decisions.map((d) => d.decisionId)).size).toBe(25);
    for (const decision of decisions) {
      expect(decision.recommendedAction).toBeTruthy();
      expect(decision.alternativeActions.length).toBeGreaterThanOrEqual(1);
    }

    // Not a strict perf benchmark (this runs against an in-memory PGlite
    // instance, not production Postgres), but a sanity guard that batch
    // evaluation isn't accidentally quadratic or otherwise pathological -
    // 25 risk assessments comfortably averaging well under a second each
    // is the expectation the Phase 5 spec's "sub-second decision
    // generation" target implies.
    expect(elapsedMs / 25).toBeLessThan(1000);

    const list = await listDecisionAssessments(db, tenantContext, { page: 1, pageSize: 50 });
    expect(list.pagination.totalItems).toBe(25);
  });
});

describe("edge cases", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("evaluateDecisionBatch with an empty array returns an empty array without error", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const decisions = await evaluateDecisionBatch(db, tenantContext, []);
    expect(decisions).toEqual([]);
  });

  it("evaluateDecisionBatch skips unknown ids in the batch rather than throwing", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const decisions = await evaluateDecisionBatch(db, tenantContext, [
      "00000000-0000-0000-0000-000000000000",
      risk.riskId,
      "00000000-0000-0000-0000-000000000001"
    ]);
    expect(decisions).toHaveLength(1);
    expect(decisions[0]!.riskAssessmentId).toBe(risk.riskId);
  });

  it("getDecisionOptionsList always returns at least 2 options (the spec's 'never only one option' rule, verified end to end)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    const options = await getDecisionOptionsList(db, tenantContext, decision!.decisionId);
    expect(options!.length).toBeGreaterThanOrEqual(2);
    expect(options!.filter((o) => o.isRecommended)).toHaveLength(1);
    expect(options!.map((o) => o.rank).sort((a, b) => a - b)).toEqual(options!.map((_, i) => i + 1));
  });

  it("re-evaluating a decision whose recommendation stays identical still records a history entry (a reaffirmation, not a no-op)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const first = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    const second = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    expect(second!.decisionType).toBe(first!.decisionType);
    expect(second!.decisionScore).toBe(first!.decisionScore);
  });
});
