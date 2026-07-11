import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { eq } from "drizzle-orm";
import { generateApiKey, hashApiKey, resolveApiKey } from "../apiKeys.js";
import { createTestTenant } from "./fixtures.js";

describe("hashApiKey / generateApiKey", () => {
  it("never returns the same string as the plaintext, and hashing is deterministic", () => {
    const { plaintext, hash } = generateApiKey();
    expect(hash).not.toBe(plaintext);
    expect(hashApiKey(plaintext)).toBe(hash);
  });

  it("produces a non-secret prefix that is a strict substring of the plaintext", () => {
    const { plaintext, prefix } = generateApiKey();
    expect(plaintext.startsWith(prefix)).toBe(true);
    expect(prefix.length).toBeLessThan(plaintext.length);
  });
});

describe("resolveApiKey", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("resolves a valid key to the correct tenant context", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext, apiKeyPlaintext } = await createTestTenant(db);

    const resolved = await resolveApiKey(db, apiKeyPlaintext);
    expect(resolved).toEqual(tenantContext);
  });

  it("returns null for a key that does not exist", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const resolved = await resolveApiKey(db, "nx_this_key_was_never_issued");
    expect(resolved).toBeNull();
  });

  it("returns null for a revoked key", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { apiKeyPlaintext, tenantContext } = await createTestTenant(db);

    await db
      .update(schema.apiKeys)
      .set({ revokedAt: new Date() })
      .where(eq(schema.apiKeys.id, tenantContext.apiKeyId));

    const resolved = await resolveApiKey(db, apiKeyPlaintext);
    expect(resolved).toBeNull();
  });

  it("updates lastUsedAt on successful resolution", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { apiKeyPlaintext, tenantContext } = await createTestTenant(db);

    await resolveApiKey(db, apiKeyPlaintext);

    const [row] = await db.select().from(schema.apiKeys).where(eq(schema.apiKeys.id, tenantContext.apiKeyId));
    expect(row?.lastUsedAt).not.toBeNull();
  });
});
