import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { recordValidationFailure } from "../validationFailures.js";
import { createTestTenant } from "./fixtures.js";

describe("recordValidationFailure", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("stores the raw payload and issues without touching the events table", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    await recordValidationFailure(db, {
      tenantId: tenantContext.tenantId,
      apiKeyId: tenantContext.apiKeyId,
      rawPayload: { title: 123 },
      issues: [{ path: ["title"], message: "expected string" }],
      requestId: "req-abc"
    });

    const rows = await db.select().from(schema.validationFailures);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.rawPayload).toEqual({ title: 123 });
    expect(rows[0]?.requestId).toBe("req-abc");

    const eventRows = await db.select().from(schema.events);
    expect(eventRows).toHaveLength(0);
  });

  it("allows tenantId/apiKeyId to be omitted when tenancy could not be determined", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    await recordValidationFailure(db, {
      rawPayload: "not even valid json shape",
      issues: [{ path: [], message: "invalid body" }]
    });

    const rows = await db.select().from(schema.validationFailures);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tenantId).toBeNull();
  });
});
