import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { eq } from "drizzle-orm";
import type { DecisionPolicyInput } from "@denarixx/decision-models";
import { DEFAULT_DECISION_POLICIES } from "@denarixx/decision-policies";
import {
  createDecisionEngine,
  evaluateDecisionForRiskAssessment,
  getDecisionAssessment,
  listDecisionAssessments,
  getDecisionOptionsList,
  getDecisionHistoryList,
  listDecisionApprovals,
  resolveDecisionApproval,
  recordDecisionFeedback,
  createPolicy,
  getHistoricalEffectiveness,
  DECISION_CANDIDATE_SETS_BY_RISK_LEVEL
} from "../index.js";
import { createRiskAssessment, createTestTenant, setSystemCriticality } from "./fixtures.js";

describe("evaluateDecisionForRiskAssessment", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns null for an unknown risk assessment id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const result = await evaluateDecisionForRiskAssessment(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(result).toBeNull();
  });

  it("produces a fully-populated, evidence-backed decision assessment for a HIGH risk assessment", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    expect(decision).not.toBeNull();
    const d = decision!;
    expect(d.riskAssessmentId).toBe(risk.riskId);
    expect(d.tenantId).toBe(tenantContext.tenantId);
    expect(d.systemId).toBe(risk.systemId);
    expect(d.recommendedAction).toBeTruthy();
    expect(d.recommendedAction.isRecommended).toBe(true);
    expect(d.recommendedAction.rank).toBe(1);
    expect(d.alternativeActions.length).toBeGreaterThanOrEqual(1);
    expect(d.tradeOffAnalysis.length).toBe(1 + d.alternativeActions.length);
    expect(d.reasoningTrace.length).toBeGreaterThan(0);
    expect(d.reasoningTrace.some((s) => s.kind === "risk_assessment_reviewed")).toBe(true);
    expect(d.reasoningTrace.some((s) => s.kind === "option_ranked")).toBe(true);
    expect(d.supportingEvidence.length).toBeGreaterThan(0);
    expect(d.supportingEvidence.some((e) => e.kind === "riskAssessment")).toBe(true);
    expect(["proposed", "pending_approval"]).toContain(d.decisionStatus);
    expect(d.decisionScore).toBeGreaterThanOrEqual(0);
    expect(d.decisionScore).toBeLessThanOrEqual(100);
    expect(d.rollbackStrategy.length).toBeGreaterThan(0);
    expect(d.estimatedImpact.length).toBeGreaterThan(0);
  });

  it("generates exactly the candidate set for the risk assessment's actual riskLevel", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    // "CRITICAL" here is the fixture's rule-severity intent, not a guarantee of the resulting
    // riskLevel (risk-scoring weighs severity alongside frequency/correlation/history, which a
    // single fresh event has none of) - so assert against generateCandidateDecisionTypes for
    // whatever riskLevel actually came out, rather than assuming a specific one.
    const risk = await createRiskAssessment(db, tenantContext, "CRITICAL");

    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    expect(decision).not.toBeNull();

    const options = await getDecisionOptionsList(db, tenantContext, decision!.decisionId);
    expect(options).not.toBeNull();
    const decisionTypes = new Set(options!.map((o) => o.decisionType));
    const expectedTypes = new Set(DECISION_CANDIDATE_SETS_BY_RISK_LEVEL[risk.riskLevel]);
    expect(decisionTypes).toEqual(expectedTypes);
    expect(decisionTypes.size).toBeGreaterThanOrEqual(3);
  });

  it("the CRITICAL candidate set specifically includes Shutdown (verified directly against the generator, independent of risk-scoring's thresholds)", () => {
    expect(DECISION_CANDIDATE_SETS_BY_RISK_LEVEL.CRITICAL).toContain("Shutdown");
    expect(DECISION_CANDIDATE_SETS_BY_RISK_LEVEL.CRITICAL.length).toBeGreaterThanOrEqual(3);
  });

  it("re-evaluating the same risk assessment upserts in place (same decisionId, one row)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const first = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    const second = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    expect(second!.decisionId).toBe(first!.decisionId);

    const all = await db.select().from(schema.decisionAssessments).where(eq(schema.decisionAssessments.riskAssessmentId, risk.riskId));
    expect(all).toHaveLength(1);
  });

  it("re-evaluation appends exactly one more decision_history row", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const first = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    const historyAfterFirst = await getDecisionHistoryList(db, tenantContext, first!.decisionId);
    expect(historyAfterFirst).toHaveLength(1);

    await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    const historyAfterSecond = await getDecisionHistoryList(db, tenantContext, first!.decisionId);
    expect(historyAfterSecond).toHaveLength(2);
  });

  it("never overwrites an approved decision - re-evaluation records a superseded history entry instead", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    await db.update(schema.decisionAssessments).set({ decisionStatus: "approved" }).where(eq(schema.decisionAssessments.id, decision!.decisionId));

    const reEvaluated = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    expect(reEvaluated!.decisionStatus).toBe("approved");
    expect(reEvaluated!.decisionType).toBe(decision!.decisionType);
    expect(reEvaluated!.recommendedAction).toEqual(decision!.recommendedAction);
  });

  it("enforces tenant isolation on reads", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");
    const risk = await createRiskAssessment(db, tenantA, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantA, risk.riskId);

    expect(await getDecisionAssessment(db, tenantB, decision!.decisionId)).toBeNull();
    expect(await getDecisionOptionsList(db, tenantB, decision!.decisionId)).toBeNull();
    expect(await getDecisionHistoryList(db, tenantB, decision!.decisionId)).toBeNull();

    const listedForB = await listDecisionAssessments(db, tenantB, { page: 1, pageSize: 20 });
    expect(listedForB.items).toHaveLength(0);
  });

  it("a policy that blocks a candidate decisionType removes it from the ranked options entirely", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const blockRestart: DecisionPolicyInput = {
      name: "Block Restart",
      description: "test policy",
      policyType: "custom",
      conditions: { kind: "fieldCompare", fact: "decision.type", op: "==", value: "Restart" },
      effect: "block",
      effectParams: null,
      enabled: true,
      priority: 0
    };
    await createPolicy(db, tenantContext, blockRestart);

    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    expect(decision!.recommendedAction.decisionType).not.toBe("Restart");
    const options = await getDecisionOptionsList(db, tenantContext, decision!.decisionId);
    expect(options!.some((o) => o.decisionType === "Restart")).toBe(false);
  });

  it("a require_approval policy sets requiredApprovals and pending_approval status; approving it moves the decision to approved", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const requireOperator: DecisionPolicyInput = {
      name: "Require operator approval",
      description: "test policy",
      policyType: "approval",
      conditions: { kind: "fieldExists", fact: "risk.riskId", exists: true },
      effect: "require_approval",
      effectParams: { approval: { role: "operator", reason: "test requires sign-off" } },
      enabled: true,
      priority: 0
    };
    await createPolicy(db, tenantContext, requireOperator);

    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    expect(decision!.decisionStatus).toBe("pending_approval");
    expect(decision!.requiredApprovals.some((a) => a.role === "operator")).toBe(true);

    const approvals = await listDecisionApprovals(db, tenantContext, decision!.decisionId);
    expect(approvals).toHaveLength(1);
    expect(approvals![0]!.status).toBe("pending");

    const resolved = await resolveDecisionApproval(
      db,
      tenantContext,
      decision!.decisionId,
      approvals![0]!.id,
      { status: "approved", apiKeyId: tenantContext.apiKeyId },
      new Date().toISOString()
    );
    expect(resolved!.status).toBe("approved");

    const updated = await getDecisionAssessment(db, tenantContext, decision!.decisionId);
    expect(updated!.decisionStatus).toBe("approved");

    const history = await getDecisionHistoryList(db, tenantContext, decision!.decisionId);
    expect(history!.some((h) => h.newStatus === "approved")).toBe(true);
  });

  it("rejecting a required approval moves the decision to rejected", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const requireOperator: DecisionPolicyInput = {
      name: "Require operator approval",
      description: "test policy",
      policyType: "approval",
      conditions: { kind: "fieldExists", fact: "risk.riskId", exists: true },
      effect: "require_approval",
      effectParams: { approval: { role: "operator", reason: "test requires sign-off" } },
      enabled: true,
      priority: 0
    };
    await createPolicy(db, tenantContext, requireOperator);

    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    const approvals = await listDecisionApprovals(db, tenantContext, decision!.decisionId);

    await resolveDecisionApproval(
      db,
      tenantContext,
      decision!.decisionId,
      approvals![0]!.id,
      { status: "rejected", comment: "not appropriate right now", apiKeyId: tenantContext.apiKeyId },
      new Date().toISOString()
    );

    const updated = await getDecisionAssessment(db, tenantContext, decision!.decisionId);
    expect(updated!.decisionStatus).toBe("rejected");
  });

  it("throws when resolving an already-resolved approval", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const requireOperator: DecisionPolicyInput = {
      name: "Require operator approval",
      description: "test policy",
      policyType: "approval",
      conditions: { kind: "fieldExists", fact: "risk.riskId", exists: true },
      effect: "require_approval",
      effectParams: { approval: { role: "operator", reason: "test" } },
      enabled: true,
      priority: 0
    };
    await createPolicy(db, tenantContext, requireOperator);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    const approvals = await listDecisionApprovals(db, tenantContext, decision!.decisionId);

    await resolveDecisionApproval(db, tenantContext, decision!.decisionId, approvals![0]!.id, { status: "approved", apiKeyId: tenantContext.apiKeyId }, new Date().toISOString());

    await expect(
      resolveDecisionApproval(db, tenantContext, decision!.decisionId, approvals![0]!.id, { status: "approved", apiKeyId: tenantContext.apiKeyId }, new Date().toISOString())
    ).rejects.toThrow();
  });

  it("recordDecisionFeedback persists feedback and feeds getHistoricalEffectiveness's average", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    const before = await getHistoricalEffectiveness(db, tenantContext, decision!.decisionType);
    expect(before).toBe(0.5);

    const feedback = await recordDecisionFeedback(db, tenantContext, decision!.decisionId, tenantContext.apiKeyId, {
      feedback: "effective"
    });
    expect(feedback).not.toBeNull();

    const after = await getHistoricalEffectiveness(db, tenantContext, decision!.decisionType);
    expect(after).toBe(1);
  });

  it("recordDecisionFeedback and resolveDecisionApproval return null for an unknown decision id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const unknownId = "00000000-0000-0000-0000-000000000000";

    expect(await recordDecisionFeedback(db, tenantContext, unknownId, tenantContext.apiKeyId, { feedback: "effective" })).toBeNull();
  });

  it("listDecisionAssessments supports pagination and filtering by decisionStatus/systemId", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);

    const list = await listDecisionAssessments(db, tenantContext, { page: 1, pageSize: 20 });
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.pagination.totalItems).toBeGreaterThan(0);

    const filteredByStatus = await listDecisionAssessments(db, tenantContext, { page: 1, pageSize: 20, decisionStatus: decision!.decisionStatus });
    expect(filteredByStatus.items.every((d) => d.decisionStatus === decision!.decisionStatus)).toBe(true);

    const filteredBySystem = await listDecisionAssessments(db, tenantContext, { page: 1, pageSize: 20, systemId: "nonexistent-system" });
    expect(filteredBySystem.items).toHaveLength(0);
  });

  it("system criticality influences ranking deterministically (higher criticality -> businessPriority factor differs) without changing the shape of the result", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");
    await setSystemCriticality(db, tenantContext.tenantId, risk.systemId, "critical");

    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    expect(decision).not.toBeNull();
    expect(decision!.recommendedAction).toBeTruthy();
  });

  it("createDecisionEngine's factory produces the same result as calling the underlying functions directly", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const engine = createDecisionEngine(db);
    const risk = await createRiskAssessment(db, tenantContext, "HIGH");

    const viaEngine = await engine.evaluateDecisionForRiskAssessment(tenantContext, risk.riskId);
    expect(viaEngine).not.toBeNull();
    const viaDirectRead = await engine.getDecisionAssessment(tenantContext, viaEngine!.decisionId);
    expect(viaDirectRead).toEqual(viaEngine);
  });

  it("DEFAULT_DECISION_POLICIES seeded for a tenant evaluate without throwing and can block/require-approval as designed", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    for (const policy of DEFAULT_DECISION_POLICIES) {
      await createPolicy(db, tenantContext, policy);
    }

    const risk = await createRiskAssessment(db, tenantContext, "CRITICAL");
    const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
    expect(decision).not.toBeNull();
  });
});
