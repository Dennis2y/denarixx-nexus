import { describe, it, expect, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { replayHistoricalEvaluation } from "@denarixx/risk-engine";
import {
  generateExplanationForRiskAssessment,
  gatherContextForRiskAssessment,
  replayExplanation
} from "../index.js";
import { createRiskAssessment, createTestTenant } from "./fixtures.js";

describe("performance", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("generates a full explanation for one risk assessment in well under a second", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);

    const start = Date.now();
    const report = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);
    const elapsedMs = Date.now() - start;

    expect(report).not.toBeNull();
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("handles many concurrent explanation generations across independent risk assessments without cross-contamination", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const risks = await Promise.all(
      Array.from({ length: 8 }, (_, i) => createRiskAssessment(db, tenantContext, { systemId: `system-${i}` }))
    );

    const reports = await Promise.all(risks.map((risk) => generateExplanationForRiskAssessment(db, tenantContext, risk.riskId)));

    expect(reports.every((r) => r !== null)).toBe(true);
    const explanationIds = new Set(reports.map((r) => r!.explanationId));
    expect(explanationIds.size).toBe(risks.length);
    for (let i = 0; i < risks.length; i++) {
      expect(reports[i]!.riskAssessmentId).toBe(risks[i]!.riskId);
      expect(reports[i]!.systemId).toBe(`system-${i}`);
    }
  });
});

describe("historical replay", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("deterministically re-derives an explanation for a risk assessment reconstructed via risk-engine's own historical replay", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    await createRiskAssessment(db, tenantContext, { systemId: "reactor-control" });

    // Re-run risk-engine's own historical replay over the already-ingested range - explainability-engine
    // never re-implements this, it only explains whatever risk-engine's replay produced.
    const replayResult = await replayHistoricalEvaluation(db, tenantContext, { systemId: "reactor-control" });
    expect(replayResult.assessments.length).toBeGreaterThan(0);
    const historicalRisk = replayResult.assessments[0]!;

    const context = await gatherContextForRiskAssessment(db, tenantContext, historicalRisk.riskId);
    expect(context).not.toBeNull();

    const asOf = "2026-01-01T00:00:00.000Z";
    const first = replayExplanation(context!, "fixed-explanation-id", asOf);
    const second = replayExplanation(context!, "fixed-explanation-id", asOf);
    expect(first).toEqual(second);
    expect(first.riskAssessmentId).toBe(historicalRisk.riskId);
  });
});
