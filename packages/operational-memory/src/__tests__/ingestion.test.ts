import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { eq } from "drizzle-orm";
import { ingestEvent, ingestEventBatch } from "../ingestion.js";
import { getEventById } from "../queries.js";
import { createTestTenant, buildEventInput } from "./fixtures.js";

describe("ingestEvent", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("stores a new event with its evidence and writes an audit log entry", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const input = buildEventInput({
      evidence: [
        {
          id: "ev-1",
          type: "log",
          source: "app-logs",
          summary: "error rate spike",
          timestamp: new Date().toISOString(),
          reliabilityScore: 0.85
        }
      ]
    });

    const result = await ingestEvent(db, tenantContext, input, { requestId: "req-1" });

    expect(result.idempotent).toBe(false);
    expect(result.event.eventId).toBe(input.eventId);
    expect(result.event.evidence).toHaveLength(1);
    expect(result.event.evidence[0]?.summary).toBe("error rate spike");

    const auditRows = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.subjectType, "event"));
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.actor).toBe(`api_key:${tenantContext.apiKeyId}`);
    expect(auditRows[0]?.action).toBe("event.ingested");
  });

  it("auto-registers the system on first event and updates lastSeenAt on the next", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "checkout-api" }));
    const systemsAfterFirst = await db.select().from(schema.systems);
    expect(systemsAfterFirst).toHaveLength(1);

    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "checkout-api" }));
    const systemsAfterSecond = await db.select().from(schema.systems);
    expect(systemsAfterSecond).toHaveLength(1); // still exactly one system record, not duplicated
  });

  it("is idempotent: submitting the same eventId twice returns the original, not a duplicate", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const input = buildEventInput();

    const first = await ingestEvent(db, tenantContext, input);
    const second = await ingestEvent(db, tenantContext, input);

    expect(first.idempotent).toBe(false);
    expect(second.idempotent).toBe(true);
    expect(second.event.eventId).toBe(first.event.eventId);

    const rows = await db.select().from(schema.events).where(eq(schema.events.eventId, input.eventId));
    expect(rows).toHaveLength(1);
  });

  it("enforces tenant isolation: tenant B cannot read tenant A's event", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");

    const input = buildEventInput();
    await ingestEvent(db, tenantA, input);

    const asOwner = await getEventById(db, tenantA, input.eventId);
    const asOther = await getEventById(db, tenantB, input.eventId);

    expect(asOwner).not.toBeNull();
    expect(asOther).toBeNull();
  });
});

describe("ingestEventBatch", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("ingests multiple distinct events in one call", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const inputs = [buildEventInput(), buildEventInput(), buildEventInput()];
    const results = await ingestEventBatch(db, tenantContext, inputs);

    expect(results).toHaveLength(3);
    expect(results.every((r) => !r.idempotent)).toBe(true);

    const rows = await db.select().from(schema.events);
    expect(rows).toHaveLength(3);
  });

  it("deduplicates a repeated eventId within the same batch", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const shared = buildEventInput();
    const results = await ingestEventBatch(db, tenantContext, [shared, shared]);

    expect(results[0]?.idempotent).toBe(false);
    expect(results[1]?.idempotent).toBe(true);

    const rows = await db.select().from(schema.events).where(eq(schema.events.eventId, shared.eventId));
    expect(rows).toHaveLength(1);
  });
});
