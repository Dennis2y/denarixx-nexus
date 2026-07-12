import { randomUUID } from "node:crypto";
import { eq, and } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import { generateApiKey, ingestEvent } from "@denarixx/operational-memory";
import { createRule, evaluateRiskForEvent } from "@denarixx/risk-engine";
import type { NexusEventInput } from "@denarixx/event-schema";
import type { TenantContext } from "@denarixx/shared-types";
import type { RiskRuleInput, RiskAssessment } from "@denarixx/risk-models";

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

function criticalSeverityRule(): RiskRuleInput {
  return {
    name: "Critical severity",
    description: "Any critical-severity event is a risk",
    category: "Safety",
    riskType: "critical-severity",
    baseRiskLevel: "CRITICAL",
    enabled: true,
    windowMinutes: 5,
    conditions: { kind: "severityAtLeast", severity: "critical" }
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

/** Creates a tenant, a rule calibrated to produce the requested riskLevel, ingests one matching event, evaluates risk, and returns the resulting RiskAssessment. */
export async function createRiskAssessment(
  db: NexusDb,
  tenantContext: TenantContext,
  targetLevel: "HIGH" | "CRITICAL" = "HIGH",
  overrides: Partial<NexusEventInput> = {}
): Promise<RiskAssessment> {
  const rule = targetLevel === "CRITICAL" ? criticalSeverityRule() : highSeverityRule();
  await createRule(db, tenantContext, rule);

  const severity = targetLevel === "CRITICAL" ? "critical" : "high";
  const result = await ingestEvent(db, tenantContext, buildEventInput({ severity, ...overrides }));
  const assessments = await evaluateRiskForEvent(db, tenantContext, result.event.eventId);
  if (assessments.length === 0) {
    throw new Error("test fixture failed to produce a risk assessment - check the rule/event severity pairing");
  }
  return assessments[0]!;
}

/** Directly sets a system's criticality tier - bypasses the API surface since Phase 5 has no dedicated endpoint for it yet. */
export async function setSystemCriticality(db: NexusDb, tenantId: string, systemKey: string, criticality: string) {
  await db
    .update(schema.systems)
    .set({ criticality })
    .where(and(eq(schema.systems.tenantId, tenantId), eq(schema.systems.systemKey, systemKey)));
}
