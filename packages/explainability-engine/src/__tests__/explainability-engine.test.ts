import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { eq } from "drizzle-orm";
import {
  createExplainabilityEngine,
  generateExplanationForRiskAssessment,
  generateExplanationForDecisionAssessment,
  getExplanation,
  getExplanationBySubject,
  listExplanations,
  getReasoningStepsList,
  getEvidenceLinksList,
  getRuleMatchesList,
  getPolicyMatchesList,
  gatherContextForRiskAssessment,
  replayExplanation
} from "../index.js";
import { createRiskAssessment, createDecisionAssessment, createTestTenant } from "./fixtures.js";

describe("generateExplanationForRiskAssessment", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns null for an unknown risk assessment id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const result = await generateExplanationForRiskAssessment(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(result).toBeNull();
  });

  it("produces a fully-populated, evidence-backed explanation for a risk assessment with no decision yet", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);

    const report = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);
    expect(report).not.toBeNull();
    expect(report!.subjectType).toBe("risk_assessment");
    expect(report!.riskAssessmentId).toBe(risk.riskId);
    expect(report!.decisionAssessmentId).toBeNull();
    expect(report!.reasoningChain.map((s) => s.traceType)).toContain("rule");
    expect(report!.reasoningChain.map((s) => s.traceType)).toContain("risk");
    expect(report!.reasoningChain.every((s) => s.traceType !== "policy" && s.traceType !== "decision")).toBe(true);
    expect(report!.evidenceLinks.length).toBeGreaterThan(0);
    expect(report!.ruleMatches).toHaveLength(1);
    expect(report!.policyMatches).toHaveLength(0);
    expect(report!.visualGraphs).toHaveLength(5);
    expect(new Set(report!.visualGraphs.map((g) => g.graphType)).size).toBe(5);
    expect(report!.narrativeExecutive.length).toBeGreaterThan(0);
    expect(report!.narrativeTechnical.length).toBeGreaterThan(0);
    expect(report!.narrativeOperator.length).toBeGreaterThan(0);
    expect(report!.narrativeAuditor.length).toBeGreaterThan(0);
    expect(report!.narrativeDeveloperSummary.length).toBeGreaterThan(0);
    expect(report!.confidence).toBe(risk.confidence);
  });

  it("re-evaluating the same risk assessment upserts in place (same explanationId, one row)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);

    const first = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);
    const second = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);
    expect(second!.explanationId).toBe(first!.explanationId);

    const rows = await db.select().from(schema.explanations).where(eq(schema.explanations.subjectId, risk.riskId));
    expect(rows).toHaveLength(1);
  });

  it("persists reasoning_steps, evidence_links, rule_matches, and risk_traces as real rows", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);

    const report = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);
    const explanationId = report!.explanationId;

    const stepRows = await db.select().from(schema.reasoningSteps).where(eq(schema.reasoningSteps.explanationId, explanationId));
    const evidenceRows = await db.select().from(schema.evidenceLinks).where(eq(schema.evidenceLinks.explanationId, explanationId));
    const ruleMatchRows = await db.select().from(schema.ruleMatches).where(eq(schema.ruleMatches.explanationId, explanationId));
    const riskTraceRows = await db.select().from(schema.riskTraces).where(eq(schema.riskTraces.explanationId, explanationId));

    expect(stepRows.length).toBe(report!.reasoningChain.length);
    expect(evidenceRows.length).toBe(report!.evidenceLinks.length);
    expect(ruleMatchRows.length).toBe(1);
    expect(riskTraceRows.length).toBe(risk.reasoningTrace.length);
  });

  it("enforces tenant isolation on reads", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");
    const risk = await createRiskAssessment(db, tenantA);

    const asOwner = await generateExplanationForRiskAssessment(db, tenantA, risk.riskId);
    expect(asOwner).not.toBeNull();

    const asOther = await generateExplanationForRiskAssessment(db, tenantB, risk.riskId);
    expect(asOther).toBeNull();
  });
});

describe("generateExplanationForDecisionAssessment", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns null for an unknown decision assessment id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const result = await generateExplanationForDecisionAssessment(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(result).toBeNull();
  });

  it("produces a fully-populated explanation whose reasoning chain covers both the risk and the decision", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    const decision = await createDecisionAssessment(db, tenantContext, risk);

    const report = await generateExplanationForDecisionAssessment(db, tenantContext, decision.decisionId);
    expect(report).not.toBeNull();
    expect(report!.subjectType).toBe("decision_assessment");
    expect(report!.decisionAssessmentId).toBe(decision.decisionId);
    expect(report!.riskAssessmentId).toBe(risk.riskId);
    expect(report!.reasoningChain.map((s) => s.traceType)).toContain("rule");
    expect(report!.reasoningChain.map((s) => s.traceType)).toContain("risk");
    expect(report!.reasoningChain.map((s) => s.traceType)).toContain("decision");
    expect(report!.confidence).toBe(decision.confidence);

    const decisionTraceRows = await db
      .select()
      .from(schema.decisionTraces)
      .where(eq(schema.decisionTraces.explanationId, report!.explanationId));
    expect(decisionTraceRows.length).toBe(decision.reasoningTrace.length);
  });
});

describe("read functions", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("getExplanation / getExplanationBySubject return the same report", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    const generated = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);

    const byId = await getExplanation(db, tenantContext, generated!.explanationId);
    const bySubject = await getExplanationBySubject(db, tenantContext, "risk_assessment", risk.riskId);
    expect(byId?.explanationId).toBe(generated!.explanationId);
    expect(bySubject?.explanationId).toBe(generated!.explanationId);
  });

  it("listExplanations paginates and filters by subjectType", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const riskA = await createRiskAssessment(db, tenantContext, { systemId: "system-a" });
    const riskB = await createRiskAssessment(db, tenantContext, { systemId: "system-b" });
    await generateExplanationForRiskAssessment(db, tenantContext, riskA.riskId);
    await generateExplanationForRiskAssessment(db, tenantContext, riskB.riskId);

    const result = await listExplanations(db, tenantContext, { page: 1, pageSize: 10, subjectType: "risk_assessment" });
    expect(result.items.length).toBe(2);
    expect(result.pagination.totalItems).toBe(2);
  });

  it("getReasoningStepsList / getEvidenceLinksList / getRuleMatchesList / getPolicyMatchesList return null for an unknown explanation and populated arrays for a known one", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    const report = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);

    expect(await getReasoningStepsList(db, tenantContext, "00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(await getEvidenceLinksList(db, tenantContext, "00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(await getRuleMatchesList(db, tenantContext, "00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(await getPolicyMatchesList(db, tenantContext, "00000000-0000-0000-0000-000000000000")).toBeNull();

    const steps = await getReasoningStepsList(db, tenantContext, report!.explanationId);
    expect(steps).not.toBeNull();
    expect(steps!.length).toBe(report!.reasoningChain.length);
    expect(steps!.some((s) => s.evidenceIds.length > 0)).toBe(true);

    const links = await getEvidenceLinksList(db, tenantContext, report!.explanationId);
    expect(links!.length).toBe(report!.evidenceLinks.length);

    const rules = await getRuleMatchesList(db, tenantContext, report!.explanationId);
    expect(rules).toHaveLength(1);

    const policies = await getPolicyMatchesList(db, tenantContext, report!.explanationId);
    expect(policies).toHaveLength(0);
  });
});

describe("replayExplanation", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("produces byte-identical output for the same context and asOf timestamp (no persistence)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext);
    const context = await gatherContextForRiskAssessment(db, tenantContext, risk.riskId);

    const asOf = "2026-01-01T00:00:00.000Z";
    const first = replayExplanation(context!, "explanation-fixed-id", asOf);
    const second = replayExplanation(context!, "explanation-fixed-id", asOf);
    expect(first).toEqual(second);

    const rows = await db.select().from(schema.explanations).where(eq(schema.explanations.subjectId, risk.riskId));
    expect(rows).toHaveLength(0);
  });
});

describe("createExplainabilityEngine", () => {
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
    const engine = createExplainabilityEngine(db);

    const viaEngine = await engine.generateExplanationForRiskAssessment(tenantContext, risk.riskId);
    const viaDirect = await getExplanationBySubject(db, tenantContext, "risk_assessment", risk.riskId);
    expect(viaEngine!.explanationId).toBe(viaDirect!.explanationId);
  });
});
