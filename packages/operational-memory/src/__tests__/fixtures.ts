import { randomUUID } from "node:crypto";
import { schema, type NexusDb } from "@denarixx/database";
import type { NexusEventInput } from "@denarixx/event-schema";
import type { TenantContext } from "@denarixx/shared-types";
import { generateApiKey } from "../apiKeys.js";

/** Creates a tenant + one hashed API key, returning both the TenantContext and the plaintext key. */
export async function createTestTenant(db: NexusDb, name = "Acme Ops") {
  const [tenant] = await db
    .insert(schema.tenants)
    .values({ name, slug: `${name.toLowerCase().replace(/\s+/g, "-")}-${randomUUID().slice(0, 8)}` })
    .returning();

  const { plaintext, hash, prefix } = generateApiKey();
  const [apiKey] = await db
    .insert(schema.apiKeys)
    .values({ tenantId: tenant!.id, keyHash: hash, keyPrefix: prefix, name: "test key" })
    .returning();

  const tenantContext: TenantContext = { tenantId: tenant!.id, apiKeyId: apiKey!.id };
  return { tenant: tenant!, apiKeyPlaintext: plaintext, tenantContext };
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
    payload: { version: "1.8.4" },
    evidence: [],
    tags: ["deployment"],
    ...overrides
  };
}
