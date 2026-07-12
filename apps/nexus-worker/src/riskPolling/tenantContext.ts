import { and, eq, isNull } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";

/**
 * The worker acts on behalf of a tenant, not any particular caller, so it
 * has no bearer key of its own to resolve. @denarixx/shared-types'
 * TenantContext requires an apiKeyId regardless (it is the platform-wide
 * tenant-scoping token - see its doc comment), and risk-engine's read/write
 * paths only ever key off tenantId, never apiKeyId, so resolving *any* one
 * active key belonging to the tenant satisfies the type truthfully without
 * fabricating an identity: the returned id really is one of that tenant's
 * own keys, just not the one that happened to ingest this particular event.
 *
 * Cached per polling cycle (`cache` is a plain Map the caller owns) so a
 * batch of events from the same tenant only costs one lookup, not one per
 * event.
 */
export async function resolveTenantContext(
  db: NexusDb,
  tenantId: string,
  cache: Map<string, TenantContext | null>
): Promise<TenantContext | null> {
  const cached = cache.get(tenantId);
  if (cached !== undefined) return cached;

  const [row] = await db
    .select({ id: schema.apiKeys.id })
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.tenantId, tenantId), isNull(schema.apiKeys.revokedAt)))
    .limit(1);

  const context: TenantContext | null = row ? { tenantId, apiKeyId: row.id } : null;
  cache.set(tenantId, context);
  return context;
}
