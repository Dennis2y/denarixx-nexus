import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { correlateEvent } from "../correlate.js";
import { listCorrelationGroups, getCorrelationGroup } from "../groups.js";
import { createTestTenant, ingestForCorrelation } from "./fixtures.js";

const T0 = new Date("2026-07-11T10:00:00.000Z").getTime();
const at = (minutesOffset: number) => new Date(T0 + minutesOffset * 60_000).toISOString();

describe("listCorrelationGroups / getCorrelationGroup", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("lists a tenant's groups and reports a status derived from recency", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, { entityId: "ent-x", occurredAt: at(0) });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "ent-x", occurredAt: at(1) });
    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });

    const list = await listCorrelationGroups(db, tenantContext, { page: 1, pageSize: 20 });
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.eventCount).toBe(2);
    // lastActivityAt is `at(1)`, far in the past relative to real "now" - so this group is "closed" by recency.
    expect(list.items[0]?.status).toBe("closed");
  });

  it("filters by status", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, { entityId: "ent-y", occurredAt: at(0) });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "ent-y", occurredAt: at(1) });
    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });

    const activeOnly = await listCorrelationGroups(db, tenantContext, { page: 1, pageSize: 20, status: "active" });
    expect(activeOnly.items).toHaveLength(0);

    const closedOnly = await listCorrelationGroups(db, tenantContext, { page: 1, pageSize: 20, status: "closed" });
    expect(closedOnly.items).toHaveLength(1);
  });

  it("returns the group with its member events ordered chronologically", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, { entityId: "ent-z", occurredAt: at(5) });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "ent-z", occurredAt: at(0) }); // earlier, ingested second
    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    const result = await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });

    const detail = await getCorrelationGroup(db, tenantContext, result.groupId!);
    expect(detail).not.toBeNull();
    expect(detail!.events).toHaveLength(2);
    expect(detail!.events[0]?.eventId).toBe(b.eventId); // earlier occurredAt first
    expect(detail!.events[1]?.eventId).toBe(a.eventId);
  });

  it("returns null for an unknown group id", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const detail = await getCorrelationGroup(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(detail).toBeNull();
  });
});
