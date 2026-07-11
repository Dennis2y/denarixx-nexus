import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { schema } from "@denarixx/database";
import { eq } from "drizzle-orm";
import { correlateEvent } from "../correlate.js";
import { createTestTenant, ingestForCorrelation } from "./fixtures.js";

const T0 = new Date("2026-07-11T10:00:00.000Z").getTime();
const at = (minutesOffset: number) => new Date(T0 + minutesOffset * 60_000).toISOString();

describe("correlateEvent", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("does not create a group for a solo event with no matches", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, { entityId: "unique-entity", occurredAt: at(0) });
    const result = await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });

    expect(result.groupId).toBeNull();
    const groups = await db.select().from(schema.correlationGroups);
    expect(groups).toHaveLength(0);
  });

  it("creates a group the first time two events are found related, containing both", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, { entityId: "entity-1", occurredAt: at(0) });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "entity-1", occurredAt: at(5) });

    // a was ingested first with nothing to correlate against yet.
    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    const result = await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });

    expect(result.groupId).not.toBeNull();
    expect(result.matchedOn).toContain("entityId");

    const groups = await db.select().from(schema.correlationGroups);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.eventCount).toBe(2);

    const memberships = await db
      .select()
      .from(schema.correlationGroupEvents)
      .where(eq(schema.correlationGroupEvents.correlationGroupId, groups[0]!.id));
    expect(memberships).toHaveLength(2);
  });

  it("adds a third related event to the same existing group", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, { entityId: "entity-2", occurredAt: at(0) });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "entity-2", occurredAt: at(5) });
    const c = await ingestForCorrelation(db, tenantContext, { entityId: "entity-2", occurredAt: at(10) });

    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    const first = await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });
    const second = await correlateEvent(db, tenantContext, c, { windowMinutes: 15 });

    expect(second.groupId).toBe(first.groupId);
    const groups = await db.select().from(schema.correlationGroups);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.eventCount).toBe(3);
  });

  it("does not correlate events outside the time window", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, { entityId: "entity-3", occurredAt: at(0) });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "entity-3", occurredAt: at(120) });

    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    const result = await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });

    expect(result.groupId).toBeNull();
    const groups = await db.select().from(schema.correlationGroups);
    expect(groups).toHaveLength(0);
  });

  it("merges two previously separate groups when a new event bridges them", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    // Group 1: A + B share entityId "ent-a" (and the default systemId).
    const a = await ingestForCorrelation(db, tenantContext, { entityId: "ent-a", occurredAt: at(0) });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "ent-a", occurredAt: at(1) });
    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });

    // Group 2: C + D share deviceId "dev-c". Give them a different systemId
    // than group 1 so the two groups stay genuinely separate until E - the
    // default systemId is shared by every fixture event otherwise, which
    // would correlate everything from the start and defeat this test.
    const c = await ingestForCorrelation(db, tenantContext, {
      systemId: "payments-api",
      deviceId: "dev-c",
      occurredAt: at(2)
    });
    const d = await ingestForCorrelation(db, tenantContext, {
      systemId: "payments-api",
      deviceId: "dev-c",
      occurredAt: at(3)
    });
    await correlateEvent(db, tenantContext, c, { windowMinutes: 15 });
    await correlateEvent(db, tenantContext, d, { windowMinutes: 15 });

    const groupsBeforeBridge = await db.select().from(schema.correlationGroups);
    expect(groupsBeforeBridge).toHaveLength(2);

    // E shares entityId with group 1's members AND deviceId with group 2's members.
    const e = await ingestForCorrelation(db, tenantContext, { entityId: "ent-a", deviceId: "dev-c", occurredAt: at(4) });
    const bridgeResult = await correlateEvent(db, tenantContext, e, { windowMinutes: 15 });

    expect(bridgeResult.mergedGroupIds.length).toBeGreaterThan(0);

    const groupsAfterBridge = await db.select().from(schema.correlationGroups);
    expect(groupsAfterBridge).toHaveLength(1);
    expect(groupsAfterBridge[0]?.eventCount).toBe(5);

    const memberships = await db
      .select()
      .from(schema.correlationGroupEvents)
      .where(eq(schema.correlationGroupEvents.correlationGroupId, groupsAfterBridge[0]!.id));
    expect(memberships).toHaveLength(5);
  });

  it("never correlates across tenants", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");

    const a = await ingestForCorrelation(db, tenantA, { entityId: "shared-entity", occurredAt: at(0) });
    await ingestForCorrelation(db, tenantB, { entityId: "shared-entity", occurredAt: at(1) });

    const result = await correlateEvent(db, tenantA, a, { windowMinutes: 15 });
    expect(result.groupId).toBeNull();
  });
});
