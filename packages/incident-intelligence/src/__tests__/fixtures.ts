import { randomUUID } from "node:crypto";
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
    systemId: "checkout-api",
    source: "github-actions",
    edition: "software-operations",
    eventType: "deployment.completed",
    occurredAt: new Date().toISOString(),
    severity: "info",
    title: "Deployment completed",
    description: "no errors observed",
    payload: {},
    evidence: [],
    tags: [],
    ...overrides
  };
}

/** Ingests an event and returns its EventRecord-shaped result (event + internal id), for feeding directly into correlateEvent. */
export async function ingestForCorrelation(db: NexusDb, tenantContext: TenantContext, overrides: Partial<NexusEventInput> = {}) {
  const result = await ingestEvent(db, tenantContext, buildEventInput(overrides));
  return { ...result.event, id: result.internalId };
}
