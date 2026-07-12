import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "../testing.js";
import {
  tenants,
  systems,
  events,
  evidence,
  riskAssessments,
  decisionAssessments,
  decisionOptions,
  explanations,
  reasoningSteps,
  evidenceLinks,
  ruleMatches,
  policyMatches,
  decisionTraces,
  riskTraces,
  trustAssessments,
  trustFactors,
  trustConflicts
} from "../schema/index.js";
import { eq } from "drizzle-orm";

describe("database schema (against PGlite, running the real migrations)", () => {
  let cleanup: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("applies migrations and allows a full tenant -> system -> event -> evidence write", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db
      .insert(tenants)
      .values({ name: "Acme Ops", slug: "acme-ops" })
      .returning();
    expect(tenant?.id).toBeTruthy();

    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "checkout-api", edition: "software-operations" })
      .returning();
    expect(system?.id).toBeTruthy();

    const [event] = await db
      .insert(events)
      .values({
        tenantId: tenant!.id,
        systemRecordId: system!.id,
        eventId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        systemId: "checkout-api",
        source: "github-actions",
        edition: "software-operations",
        eventType: "deployment.completed",
        occurredAt: new Date(),
        receivedAt: new Date(),
        severity: "info",
        title: "Deployment completed",
        description: "no errors",
        payload: { version: "1.8.4" },
        tags: ["deployment"]
      })
      .returning();
    expect(event?.id).toBeTruthy();

    await db.insert(evidence).values({
      eventId: event!.id,
      evidenceId: "ev-1",
      tenantId: tenant!.id,
      type: "log",
      source: "app-logs",
      summary: "deployment log line",
      timestamp: new Date(),
      reliabilityScore: 0.9
    });

    const storedEvidence = await db.select().from(evidence).where(eq(evidence.eventId, event!.id));
    expect(storedEvidence).toHaveLength(1);
    expect(storedEvidence[0]?.reliabilityScore).toBeCloseTo(0.9);
  });

  it("enforces the (tenantId, eventId) uniqueness constraint that backs idempotency", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-uniq" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "sys-1", edition: "software-operations" })
      .returning();

    const eventRow = {
      tenantId: tenant!.id,
      systemRecordId: system!.id,
      eventId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      systemId: "sys-1",
      source: "test",
      edition: "software-operations",
      eventType: "deployment.completed",
      occurredAt: new Date(),
      receivedAt: new Date(),
      severity: "info" as const,
      title: "first",
      description: "first",
      payload: {},
      tags: []
    };

    await db.insert(events).values(eventRow);
    await expect(db.insert(events).values(eventRow)).rejects.toThrow();
  });

  it("rejects an evidence row referencing a non-existent event (FK integrity)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    await expect(
      db.insert(evidence).values({
        eventId: "00000000-0000-0000-0000-000000000000",
        evidenceId: "ev-orphan",
        tenantId: "00000000-0000-0000-0000-000000000000",
        type: "log",
        source: "x",
        summary: "orphan evidence",
        timestamp: new Date(),
        reliabilityScore: 0.5
      })
    ).rejects.toThrow();
  });

  it("applies the Phase 5 decision tables' migrations and allows a full risk assessment -> decision assessment -> decision option write", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "Acme Ops", slug: "acme-ops-decision" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "reactor-control", edition: "software-operations" })
      .returning();

    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "HIGH",
        riskScore: 70,
        confidence: 0.8,
        summary: "test risk summary",
        recommendation: "test risk recommendation",
        reasoningTrace: []
      })
      .returning();
    expect(risk?.id).toBeTruthy();

    const [decision] = await db
      .insert(decisionAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskAssessmentId: risk!.id,
        decisionType: "Restart",
        decisionScore: 65,
        confidence: 0.7,
        priority: "HIGH",
        recommendedAction: { decisionType: "Restart" },
        alternativeActions: [],
        reasoningTrace: [],
        supportingEvidence: [],
        tradeOffAnalysis: [],
        estimatedImpact: "Service restored within minutes",
        estimatedCost: 0.2,
        estimatedBenefit: 0.8,
        estimatedRiskReduction: 0.6,
        requiredApprovals: [],
        rollbackStrategy: "Revert to previous known-good state",
        executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: 5, notes: "" }
      })
      .returning();
    expect(decision?.id).toBeTruthy();

    await db.insert(decisionOptions).values({
      decisionId: decision!.id,
      tenantId: tenant!.id,
      decisionType: "Restart",
      description: "Restart the affected service",
      pros: ["Fast", "Low cost"],
      cons: ["Brief downtime"],
      estimatedImpact: "Service restored within minutes",
      estimatedCost: 0.2,
      estimatedBenefit: 0.8,
      estimatedRiskReduction: 0.6,
      policyCompliant: true,
      requiredApprovals: [],
      rankScore: 90,
      rank: 1,
      isRecommended: true
    });

    const storedOptions = await db.select().from(decisionOptions).where(eq(decisionOptions.decisionId, decision!.id));
    expect(storedOptions).toHaveLength(1);
    expect(storedOptions[0]?.isRecommended).toBe(true);
  });

  it("enforces the (tenantId, riskAssessmentId) uniqueness constraint on decision_assessments", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-decision-uniq" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "sys-1", edition: "software-operations" })
      .returning();
    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "MEDIUM",
        riskScore: 50,
        confidence: 0.6,
        summary: "s",
        recommendation: "r",
        reasoningTrace: []
      })
      .returning();

    const decisionRow = {
      tenantId: tenant!.id,
      systemId: system!.systemKey,
      riskAssessmentId: risk!.id,
      decisionType: "Monitor",
      decisionScore: 10,
      confidence: 0.5,
      priority: "LOW" as const,
      recommendedAction: {},
      alternativeActions: [],
      reasoningTrace: [],
      supportingEvidence: [],
      tradeOffAnalysis: [],
      estimatedImpact: "none",
      estimatedCost: 0,
      estimatedBenefit: 0,
      estimatedRiskReduction: 0,
      requiredApprovals: [],
      rollbackStrategy: "n/a",
      executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: null, notes: "" }
    };

    await db.insert(decisionAssessments).values(decisionRow);
    await expect(db.insert(decisionAssessments).values(decisionRow)).rejects.toThrow();
  });

  it("rejects a decision_assessments row referencing a non-existent risk assessment (FK integrity)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-decision-fk" }).returning();

    await expect(
      db.insert(decisionAssessments).values({
        tenantId: tenant!.id,
        systemId: "sys-1",
        riskAssessmentId: "00000000-0000-0000-0000-000000000000",
        decisionType: "Monitor",
        decisionScore: 10,
        confidence: 0.5,
        priority: "LOW",
        recommendedAction: {},
        alternativeActions: [],
        reasoningTrace: [],
        supportingEvidence: [],
        tradeOffAnalysis: [],
        estimatedImpact: "none",
        estimatedCost: 0,
        estimatedBenefit: 0,
        estimatedRiskReduction: 0,
        requiredApprovals: [],
        rollbackStrategy: "n/a",
        executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: null, notes: "" }
      })
    ).rejects.toThrow();
  });

  it("applies the Phase 6 explainability tables' migrations and allows a full explanation -> reasoning step -> evidence link write", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "Acme Ops", slug: "acme-ops-explain" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "reactor-control", edition: "software-operations" })
      .returning();

    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "HIGH",
        riskScore: 70,
        confidence: 0.8,
        summary: "test risk summary",
        recommendation: "test risk recommendation",
        reasoningTrace: []
      })
      .returning();
    expect(risk?.id).toBeTruthy();

    const [explanation] = await db
      .insert(explanations)
      .values({
        tenantId: tenant!.id,
        subjectType: "risk_assessment",
        subjectId: risk!.id,
        riskAssessmentId: risk!.id,
        systemId: system!.systemKey,
        summary: "Explanation summary",
        narrativeExecutive: "Executive narrative",
        narrativeTechnical: "Technical narrative",
        narrativeOperator: "Operator narrative",
        narrativeAuditor: "Auditor narrative",
        narrativeDeveloperSummary: "Developer narrative",
        reasoningChain: [],
        evidenceLinks: [],
        ruleMatches: [],
        policyMatches: [],
        visualGraphs: [],
        confidence: 0.8,
        evidenceCompleteness: 1,
        generatorVersion: "1.0.0"
      })
      .returning();
    expect(explanation?.id).toBeTruthy();

    const [step] = await db
      .insert(reasoningSteps)
      .values({
        explanationId: explanation!.id,
        tenantId: tenant!.id,
        stepOrder: 0,
        traceType: "risk",
        description: "Risk rule matched",
        detail: {}
      })
      .returning();
    expect(step?.id).toBeTruthy();

    await db.insert(evidenceLinks).values({
      explanationId: explanation!.id,
      tenantId: tenant!.id,
      reasoningStepId: step!.id,
      sourceType: "risk_assessment",
      sourceId: risk!.id,
      description: "Cites the underlying risk assessment"
    });

    const storedLinks = await db.select().from(evidenceLinks).where(eq(evidenceLinks.explanationId, explanation!.id));
    expect(storedLinks).toHaveLength(1);
    expect(storedLinks[0]?.sourceType).toBe("risk_assessment");
  });

  it("enforces the (tenantId, subjectType, subjectId) uniqueness constraint on explanations", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-explain-uniq" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "sys-1", edition: "software-operations" })
      .returning();
    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "MEDIUM",
        riskScore: 50,
        confidence: 0.6,
        summary: "s",
        recommendation: "r",
        reasoningTrace: []
      })
      .returning();

    const explanationRow = {
      tenantId: tenant!.id,
      subjectType: "risk_assessment" as const,
      subjectId: risk!.id,
      riskAssessmentId: risk!.id,
      systemId: system!.systemKey,
      summary: "s",
      narrativeExecutive: "e",
      narrativeTechnical: "t",
      narrativeOperator: "o",
      narrativeAuditor: "a",
      narrativeDeveloperSummary: "d",
      reasoningChain: [],
      evidenceLinks: [],
      ruleMatches: [],
      policyMatches: [],
      visualGraphs: [],
      confidence: 0.5,
      evidenceCompleteness: 0.5,
      generatorVersion: "1.0.0"
    };

    await db.insert(explanations).values(explanationRow);
    await expect(db.insert(explanations).values(explanationRow)).rejects.toThrow();
  });

  it("rejects an evidence_links row referencing a non-existent explanation (FK integrity)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    await expect(
      db.insert(evidenceLinks).values({
        explanationId: "00000000-0000-0000-0000-000000000000",
        tenantId: "00000000-0000-0000-0000-000000000000",
        sourceType: "event",
        sourceId: "evt-orphan",
        description: "orphan evidence link"
      })
    ).rejects.toThrow();
  });

  it("allows a full explanation -> rule_matches / policy_matches / decision_traces / risk_traces write for a decision-subject explanation", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "Acme Ops", slug: "acme-ops-explain-2" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "reactor-control", edition: "software-operations" })
      .returning();
    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "HIGH",
        riskScore: 70,
        confidence: 0.8,
        summary: "s",
        recommendation: "r",
        reasoningTrace: []
      })
      .returning();
    const [decision] = await db
      .insert(decisionAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskAssessmentId: risk!.id,
        decisionType: "Restart",
        decisionScore: 65,
        confidence: 0.7,
        priority: "HIGH",
        recommendedAction: { decisionType: "Restart" },
        alternativeActions: [],
        reasoningTrace: [],
        supportingEvidence: [],
        tradeOffAnalysis: [],
        estimatedImpact: "Service restored within minutes",
        estimatedCost: 0.2,
        estimatedBenefit: 0.8,
        estimatedRiskReduction: 0.6,
        requiredApprovals: [],
        rollbackStrategy: "Revert to previous known-good state",
        executionConstraints: { requiresMaintenanceWindow: false, prerequisiteActions: [], estimatedDurationMinutes: 5, notes: "" }
      })
      .returning();

    const [explanation] = await db
      .insert(explanations)
      .values({
        tenantId: tenant!.id,
        subjectType: "decision_assessment",
        subjectId: decision!.id,
        decisionAssessmentId: decision!.id,
        systemId: system!.systemKey,
        summary: "s",
        narrativeExecutive: "e",
        narrativeTechnical: "t",
        narrativeOperator: "o",
        narrativeAuditor: "a",
        narrativeDeveloperSummary: "d",
        reasoningChain: [],
        evidenceLinks: [],
        ruleMatches: [],
        policyMatches: [],
        visualGraphs: [],
        confidence: 0.7,
        evidenceCompleteness: 0.9,
        generatorVersion: "1.0.0"
      })
      .returning();

    await db.insert(ruleMatches).values({
      explanationId: explanation!.id,
      tenantId: tenant!.id,
      ruleName: "snapshot rule",
      riskType: "test-risk",
      category: "Operational",
      matched: true,
      conditionSummary: "condition summary"
    });

    await db.insert(policyMatches).values({
      explanationId: explanation!.id,
      tenantId: tenant!.id,
      policyName: "snapshot policy",
      effect: "require_approval",
      matched: true,
      blocked: false,
      requiredApprovalRoles: ["operator"]
    });

    await db.insert(decisionTraces).values({
      explanationId: explanation!.id,
      tenantId: tenant!.id,
      decisionAssessmentId: decision!.id,
      stepOrder: 0,
      stepKind: "risk_assessment_reviewed",
      description: "Reviewed the underlying risk assessment"
    });

    await db.insert(riskTraces).values({
      explanationId: explanation!.id,
      tenantId: tenant!.id,
      riskAssessmentId: risk!.id,
      stepOrder: 0,
      stepKind: "rule_matched",
      description: "Rule matched"
    });

    const storedRuleMatches = await db.select().from(ruleMatches).where(eq(ruleMatches.explanationId, explanation!.id));
    const storedPolicyMatches = await db
      .select()
      .from(policyMatches)
      .where(eq(policyMatches.explanationId, explanation!.id));
    const storedDecisionTraces = await db
      .select()
      .from(decisionTraces)
      .where(eq(decisionTraces.explanationId, explanation!.id));
    const storedRiskTraces = await db.select().from(riskTraces).where(eq(riskTraces.explanationId, explanation!.id));

    expect(storedRuleMatches).toHaveLength(1);
    expect(storedPolicyMatches).toHaveLength(1);
    expect(storedDecisionTraces).toHaveLength(1);
    expect(storedRiskTraces).toHaveLength(1);
  });

  it("applies the Phase 7 trust tables' migrations and allows a full trust assessment -> factor -> conflict write, and sets trustedAt on the risk assessment", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "Acme Ops", slug: "acme-ops-trust" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "reactor-control", edition: "software-operations" })
      .returning();

    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "HIGH",
        riskScore: 70,
        confidence: 0.8,
        summary: "test risk summary",
        recommendation: "test risk recommendation",
        reasoningTrace: []
      })
      .returning();
    expect(risk?.id).toBeTruthy();
    expect(risk?.trustedAt).toBeNull();

    const [trustAssessment] = await db
      .insert(trustAssessments)
      .values({
        tenantId: tenant!.id,
        subjectType: "risk_assessment",
        subjectId: risk!.id,
        riskAssessmentId: risk!.id,
        systemId: system!.systemKey,
        trustScore: 0.72,
        trustLevel: "HIGH",
        factors: [],
        conflicts: [],
        evidenceQuantity: 3,
        evidenceQualityScore: 0.8,
        sourceReliabilityScore: 0.85,
        agreementScore: 0.9,
        freshnessScore: 0.7,
        conflictPenalty: 0.1,
        summary: "Trust summary",
        generatorVersion: "1.0.0"
      })
      .returning();
    expect(trustAssessment?.id).toBeTruthy();

    const [factor] = await db
      .insert(trustFactors)
      .values({
        trustAssessmentId: trustAssessment!.id,
        tenantId: tenant!.id,
        dimension: "evidence_quantity",
        rawValue: 3,
        normalized: 0.6,
        weight: 0.2,
        contribution: 0.12,
        rationale: "3 evidence links observed"
      })
      .returning();
    expect(factor?.id).toBeTruthy();

    await db.insert(trustConflicts).values({
      trustAssessmentId: trustAssessment!.id,
      tenantId: tenant!.id,
      type: "missing_evidence",
      severity: "moderate",
      description: "No correlation group evidence despite a correlated risk",
      sourceIds: [`risk_assessment:${risk!.id}`]
    });

    await db.update(riskAssessments).set({ trustedAt: new Date() }).where(eq(riskAssessments.id, risk!.id));
    const [updatedRisk] = await db.select().from(riskAssessments).where(eq(riskAssessments.id, risk!.id));
    expect(updatedRisk?.trustedAt).not.toBeNull();

    const storedFactors = await db.select().from(trustFactors).where(eq(trustFactors.trustAssessmentId, trustAssessment!.id));
    const storedConflicts = await db
      .select()
      .from(trustConflicts)
      .where(eq(trustConflicts.trustAssessmentId, trustAssessment!.id));

    expect(storedFactors).toHaveLength(1);
    expect(storedConflicts).toHaveLength(1);
    expect(storedConflicts[0]?.type).toBe("missing_evidence");
  });

  it("enforces the (tenantId, subjectType, subjectId) uniqueness constraint on trust_assessments", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-trust-uniq" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "sys-1", edition: "software-operations" })
      .returning();
    const [risk] = await db
      .insert(riskAssessments)
      .values({
        tenantId: tenant!.id,
        systemId: system!.systemKey,
        riskType: "test-risk",
        category: "Operational",
        riskLevel: "MEDIUM",
        riskScore: 50,
        confidence: 0.6,
        summary: "s",
        recommendation: "r",
        reasoningTrace: []
      })
      .returning();

    const trustRow = {
      tenantId: tenant!.id,
      subjectType: "risk_assessment" as const,
      subjectId: risk!.id,
      riskAssessmentId: risk!.id,
      systemId: system!.systemKey,
      trustScore: 0.5,
      trustLevel: "MODERATE" as const,
      factors: [],
      conflicts: [],
      evidenceQuantity: 1,
      evidenceQualityScore: 0.5,
      sourceReliabilityScore: 0.5,
      agreementScore: 0.5,
      freshnessScore: 0.5,
      conflictPenalty: 0,
      summary: "s",
      generatorVersion: "1.0.0"
    };

    await db.insert(trustAssessments).values(trustRow);
    await expect(db.insert(trustAssessments).values(trustRow)).rejects.toThrow();
  });

  it("rejects a trust_factors row referencing a non-existent trust assessment (FK integrity)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    await expect(
      db.insert(trustFactors).values({
        trustAssessmentId: "00000000-0000-0000-0000-000000000000",
        tenantId: "00000000-0000-0000-0000-000000000000",
        dimension: "agreement",
        rawValue: 1,
        normalized: 1,
        weight: 0.25,
        contribution: 0.25,
        rationale: "orphan factor"
      })
    ).rejects.toThrow();
  });
});
