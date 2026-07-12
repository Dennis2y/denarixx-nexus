import { randomUUID } from "node:crypto";
import { schema, type NexusDb } from "@denarixx/database";
import { generateApiKey, ingestEvent } from "@denarixx/operational-memory";
import { createRule, evaluateRiskForEvent } from "@denarixx/risk-engine";
import { evaluateDecisionForRiskAssessment, seedDefaultPoliciesForTenant } from "@denarixx/decision-engine";
import { DEFAULT_DECISION_POLICIES } from "@denarixx/decision-policies";
import { generateExplanationForRiskAssessment, generateExplanationForDecisionAssessment } from "@denarixx/explainability-engine";
import type { NexusEventInput } from "@denarixx/event-schema";
import type { TenantContext } from "@denarixx/shared-types";
import type { RiskRuleInput, RiskAssessment } from "@denarixx/risk-models";
import type { DecisionAssessment } from "@denarixx/decision-models";
import type { ExplainabilityReport } from "@denarixx/explanation-models";

export async function createTestTenant(db: NexusDb, name = "Acme Ops") {
  const [tenant] = await db
    .insert(schema.tenants)
    .values({ name, slug: `${name.toLowerCase().replace(/\s+/g, "-")}-${randomUUID().slice(0, 8)}` })
    .returning();

  const { hash, prefix } = generateApiKey();
  const [apiKey] = await db
    .insert(schema.apiKeys)
    .values({ tenantId: tenant!.id, keyHash: hash, keyPrefix: prefix, name: "test key" })
    .returning();

  const tenantContext: TenantContext = { tenantId: tenant!.id, apiKeyId: apiKey!.id };
  return { tenant: tenant!, tenantContext };
}

export function buildEventInput(overrides: Partial<NexusEventInput> = {}): NexusEventInput {
  return {
    eventId: randomUUID(),
    tenantId: "placeholder-overwritten-by-server",
    systemId: "reactor-control",
    source: "sensor-array",
    edition: "software-operations",
    eventType: "sensor.reading",
    occurredAt: new Date().toISOString(),
    severity: "info",
    title: "Sensor reading",
    description: "Routine sensor reading",
    payload: {},
    evidence: [],
    tags: [],
    ...overrides
  };
}

function highSeverityRule(): RiskRuleInput {
  return {
    name: "High severity",
    description: "Any high-severity event is a risk",
    category: "Operational",
    riskType: "high-severity",
    baseRiskLevel: "HIGH",
    enabled: true,
    windowMinutes: 5,
    conditions: { kind: "severityAtLeast", severity: "high" }
  };
}

/** Creates a tenant, a high-severity rule, ingests one matching event, evaluates risk, and returns the resulting RiskAssessment. */
export async function createRiskAssessment(
  db: NexusDb,
  tenantContext: TenantContext,
  overrides: Partial<NexusEventInput> = {}
): Promise<RiskAssessment> {
  await createRule(db, tenantContext, highSeverityRule());
  const result = await ingestEvent(db, tenantContext, buildEventInput({ severity: "high", ...overrides }));
  const assessments = await evaluateRiskForEvent(db, tenantContext, result.event.eventId);
  if (assessments.length === 0) {
    throw new Error("test fixture failed to produce a risk assessment - check the rule/event severity pairing");
  }
  return assessments[0]!;
}

/** Seeds the default decision policies and evaluates a decision for the given risk assessment. */
export async function createDecisionAssessment(db: NexusDb, tenantContext: TenantContext, risk: RiskAssessment): Promise<DecisionAssessment> {
  await seedDefaultPoliciesForTenant(db, tenantContext, DEFAULT_DECISION_POLICIES);
  const decision = await evaluateDecisionForRiskAssessment(db, tenantContext, risk.riskId);
  if (!decision) {
    throw new Error("test fixture failed to produce a decision assessment");
  }
  return decision;
}

/** Generates and persists an explanation for a risk assessment - trust-engine's context gathering requires one to already exist. */
export async function createExplanationForRisk(db: NexusDb, tenantContext: TenantContext, risk: RiskAssessment): Promise<ExplainabilityReport> {
  const report = await generateExplanationForRiskAssessment(db, tenantContext, risk.riskId);
  if (!report) {
    throw new Error("test fixture failed to produce an explanation for the risk assessment");
  }
  return report;
}

/** Generates and persists an explanation for a decision assessment - trust-engine's context gathering requires one to already exist. */
export async function createExplanationForDecision(
  db: NexusDb,
  tenantContext: TenantContext,
  decision: DecisionAssessment
): Promise<ExplainabilityReport> {
  const report = await generateExplanationForDecisionAssessment(db, tenantContext, decision.decisionId);
  if (!report) {
    throw new Error("test fixture failed to produce an explanation for the decision assessment");
  }
  return report;
}
