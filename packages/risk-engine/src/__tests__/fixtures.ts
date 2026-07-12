import { randomUUID } from "node:crypto";
import { eq, and } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import { generateApiKey, ingestEvent } from "@denarixx/operational-memory";
import type { NexusEventInput } from "@denarixx/event-schema";
import type { TenantContext } from "@denarixx/shared-types";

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

/** Ingests an event via operational-memory and returns its public eventId, ready to feed into risk-engine's evaluate functions. */
export async function ingestForRisk(db: NexusDb, tenantContext: TenantContext, overrides: Partial<NexusEventInput> = {}) {
  const result = await ingestEvent(db, tenantContext, buildEventInput(overrides));
  return result.event.eventId;
}

/** Directly sets a system's criticality tier - bypasses the API surface since Phase 4 has no dedicated endpoint for it yet. */
export async function setSystemCriticality(db: NexusDb, tenantId: string, systemKey: string, criticality: string) {
  await db
    .update(schema.systems)
    .set({ criticality })
    .where(and(eq(schema.systems.tenantId, tenantId), eq(schema.systems.systemKey, systemKey)));
}
