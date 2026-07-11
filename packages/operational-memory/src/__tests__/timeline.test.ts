import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { ingestEvent } from "../ingestion.js";
import { getEventTimeline } from "../timeline.js";
import { createTestTenant, buildEventInput } from "./fixtures.js";

const T0 = new Date("2026-07-11T10:00:00.000Z").getTime();
const at = (minutesOffset: number) => new Date(T0 + minutesOffset * 60_000).toISOString();

describe("getEventTimeline", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns events around a timestamp within the window, ascending", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-1", occurredAt: at(-100) })); // outside
    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-1", occurredAt: at(-5) }));
    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-1", occurredAt: at(0) }));
    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-1", occurredAt: at(5) }));
    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-1", occurredAt: at(100) })); // outside

    const result = await getEventTimeline(db, tenantContext, {
      systemId: "sys-1",
      around: at(0),
      windowMinutes: 15,
      page: 1,
      pageSize: 20
    });

    expect(result.items).toHaveLength(3);
    const timestamps = result.items.map((e) => e.occurredAt);
    expect(timestamps).toEqual([...timestamps].sort());
  });

  it("returns the events immediately before a timestamp, ascending", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    for (let i = 0; i < 5; i += 1) {
      await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-2", occurredAt: at(i * 10) }));
    }

    const result = await getEventTimeline(db, tenantContext, {
      systemId: "sys-2",
      before: at(35),
      page: 1,
      pageSize: 2
    });

    expect(result.items).toHaveLength(2);
    // closest two before minute 35 are minute 20 and minute 30
    expect(result.items[0]?.occurredAt).toBe(at(20));
    expect(result.items[1]?.occurredAt).toBe(at(30));
  });

  it("returns the events immediately after a timestamp, ascending", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    for (let i = 0; i < 5; i += 1) {
      await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-3", occurredAt: at(i * 10) }));
    }

    const result = await getEventTimeline(db, tenantContext, {
      systemId: "sys-3",
      after: at(5),
      page: 1,
      pageSize: 2
    });

    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.occurredAt).toBe(at(10));
    expect(result.items[1]?.occurredAt).toBe(at(20));
  });

  it("paginates a plain system timeline with accurate totals", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    for (let i = 0; i < 5; i += 1) {
      await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-4", occurredAt: at(i) }));
    }

    const result = await getEventTimeline(db, tenantContext, { systemId: "sys-4", page: 2, pageSize: 2 });
    expect(result.items).toHaveLength(2);
    expect(result.pagination).toEqual({ page: 2, pageSize: 2, totalItems: 5, totalPages: 3 });
  });

  it("restricts to an explicit set of internal event ids when eventIds is given", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-5", occurredAt: at(0) }));
    await ingestEvent(db, tenantContext, buildEventInput({ systemId: "sys-5", occurredAt: at(1) }));

    const result = await getEventTimeline(db, tenantContext, {
      eventIds: [a.internalId],
      page: 1,
      pageSize: 20
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.eventId).toBe(a.event.eventId);
  });

  it("returns empty when neither eventIds nor systemId is given", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const result = await getEventTimeline(db, tenantContext, { page: 1, pageSize: 20 });
    expect(result.items).toEqual([]);
  });
});
