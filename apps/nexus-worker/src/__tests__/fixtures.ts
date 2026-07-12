import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import { generateApiKey, ingestEvent } from "@denarixx/operational-memory";
import type { NexusEventInput } from "@denarixx/event-schema";
import type { TenantContext } from "@denarixx/shared-types";
import { DEFAULT_RISK_RULES } from "@denarixx/risk-rules";
import { createRiskEngine } from "@denarixx/risk-engine";

export async function createTestTenant(db: NexusDb, name = "Worker Test Co") {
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
  return { tenant: tenant!, apiKey: apiKey!, tenantContext };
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
    severity: "critical",
    title: "Sensor reading",
    description: "Routine sensor reading",
    payload: {},
    evidence: [],
    tags: [],
    ...overrides
  };
}

/** Ingests one event and returns its internal id + public eventId. */
export async function ingestPendingEvent(db: NexusDb, tenantContext: TenantContext, overrides: Partial<NexusEventInput> = {}) {
  const result = await ingestEvent(db, tenantContext, buildEventInput(overrides));
  return { internalId: result.internalId, eventId: result.event.eventId };
}

/**
 * Revokes a tenant's only API key after an event has already been ingested
 * with it - simulates the "worker gets to a queued event only after that
 * event's original key was revoked" edge case, without hand-rolling a raw
 * events insert that would have to duplicate ingestEvent's system
 * auto-registration logic.
 */
export async function revokeApiKey(db: NexusDb, apiKeyId: string) {
  await db.update(schema.apiKeys).set({ revokedAt: new Date() }).where(eq(schema.apiKeys.id, apiKeyId));
}

export async function seedDefaultRules(db: NexusDb, tenantContext: TenantContext) {
  const riskEngine = createRiskEngine(db);
  await riskEngine.seedDefaultRules(tenantContext, DEFAULT_RISK_RULES);
}

/** Corrupts a tenant's first risk rule's stored conditions so toRiskRuleDefinition throws - used to test that one bad rule can't wedge the whole evaluation cycle. */
export async function corruptFirstRuleConditions(db: NexusDb, tenantId: string) {
  const [rule] = await db.select().from(schema.riskRules).where(eq(schema.riskRules.tenantId, tenantId)).limit(1);
  if (!rule) throw new Error("no rule to corrupt - seed default rules first");
  await db.update(schema.riskRules).set({ conditions: { kind: "not-a-real-condition-kind" } }).where(eq(schema.riskRules.id, rule.id));
}
