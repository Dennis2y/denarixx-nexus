import { createHash, randomBytes } from "node:crypto";
import { eq, isNull, and } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";

/** SHA-256 hex digest - only this is ever persisted, never the raw key. */
export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

/**
 * Generates a new development API key. The plaintext is returned exactly
 * once to the caller (to hand to whoever will use it) - only its hash and a
 * short, non-secret prefix are ever stored.
 */
export function generateApiKey(): { plaintext: string; hash: string; prefix: string } {
  const raw = randomBytes(24).toString("base64url");
  const plaintext = `nx_${raw}`;
  return {
    plaintext,
    hash: hashApiKey(plaintext),
    prefix: plaintext.slice(0, 12)
  };
}

/**
 * Resolves a raw bearer key to a TenantContext, or null if the key is
 * unknown or revoked. This is the one function nexus-api's auth plugin
 * calls - it is the seam where a real auth mechanism (OAuth/OIDC, key
 * rotation, scoped permissions) replaces the development API-key mechanism
 * later without any route handler changing.
 */
export async function resolveApiKey(db: NexusDb, rawKey: string): Promise<TenantContext | null> {
  const hash = hashApiKey(rawKey);
  const [row] = await db
    .select({ id: schema.apiKeys.id, tenantId: schema.apiKeys.tenantId })
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.keyHash, hash), isNull(schema.apiKeys.revokedAt)))
    .limit(1);

  if (!row) return null;

  await db
    .update(schema.apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.apiKeys.id, row.id));

  return { tenantId: row.tenantId, apiKeyId: row.id };
}
