import { describe, it, expect, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { replayHistoricalEvaluation } from "@denarixx/risk-engine";
import { DEFAULT_TRUST_TENANT_CONFIG } from "@denarixx/trust-models";
import { generateTrustAssessmentForRiskAssessment, gatherContextForRiskAssessment, replayTrustAssessment } from "../index.js";
import { createRiskAssessment, createExplanationForRisk, createTestTenant } from "./fixtures.js";

describe("performance", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("generates a full trust assessment for one already-explained risk assessment in well under a second", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    await createExplanationForRisk(db, tenantContext, risk);

    const start = Date.now();
    const assessment = await generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId);
    const elapsedMs = Date.now() - start;

    expect(assessment).not.toBeNull();
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("handles many concurrent trust assessment generations across independent risk assessments without cross-contamination", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const risks = await Promise.all(
      Array.from({ length: 20 }, (_, i) => createRiskAssessment(db, tenantContext, { systemId: `system-${i}` }))
    );
    await Promise.all(risks.map((risk) => createExplanationForRisk(db, tenantContext, risk)));

    const assessments = await Promise.all(
      risks.map((risk) => generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId))
    );

    expect(assessments.every((a) => a !== null)).toBe(true);
    const trustIds = new Set(assessments.map((a) => a!.trustId));
    expect(trustIds.size).toBe(risks.length);
    for (let i = 0; i < risks.length; i++) {
      expect(assessments[i]!.riskAssessmentId).toBe(risks[i]!.riskId);
      expect(assessments[i]!.systemId).toBe(`system-${i}`);
    }
  });

  it("processes a high-volume batch (30 pending, already-explained risk assessments) correctly in one pass", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const risks: Awaited<ReturnType<typeof createRiskAssessment>>[] = [];
    for (let i = 0; i < 30; i++) {
      const risk = await createRiskAssessment(db, tenantContext, { systemId: `bulk-system-${i}` });
      await createExplanationForRisk(db, tenantContext, risk);
      risks.push(risk);
    }

    const start = Date.now();
    const assessments = await Promise.all(
      risks.map((risk) => generateTrustAssessmentForRiskAssessment(db, tenantContext, risk.riskId))
    );
    const elapsedMs = Date.now() - start;

    expect(assessments.every((a) => a !== null)).toBe(true);
    expect(new Set(assessments.map((a) => a!.trustId)).size).toBe(30);
    expect(elapsedMs).toBeLessThan(10_000);
  });
});

describe("historical replay", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("deterministically re-derives a trust assessment for a risk assessment reconstructed via risk-engine's own historical replay", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, { systemId: "reactor-control" });
    await createExplanationForRisk(db, tenantContext, risk);

    const replayResult = await replayHistoricalEvaluation(db, tenantContext, { systemId: "reactor-control" });
    expect(replayResult.assessments.length).toBeGreaterThan(0);
    const historicalRisk = replayResult.assessments[0]!;

    const context = await gatherContextForRiskAssessment(db, tenantContext, historicalRisk.riskId);
    expect(context).not.toBeNull();

    const config = { tenantId: tenantContext.tenantId, ...DEFAULT_TRUST_TENANT_CONFIG };
    const asOf = "2026-01-01T00:00:00.000Z";
    const first = replayTrustAssessment(context!, "fixed-trust-id", asOf, config);
    const second = replayTrustAssessment(context!, "fixed-trust-id", asOf, config);
    expect(first).toEqual(second);
    expect(first.riskAssessmentId).toBe(historicalRisk.riskId);
  });
});
