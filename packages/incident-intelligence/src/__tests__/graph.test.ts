import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { correlateEvent } from "../correlate.js";
import { getEventGraph } from "../graph.js";
import { createTestTenant, ingestForCorrelation } from "./fixtures.js";

const T0 = new Date("2026-07-11T10:00:00.000Z").getTime();
const at = (minutesOffset: number) => new Date(T0 + minutesOffset * 60_000).toISOString();

describe("getEventGraph", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("composes event, evidence, related events, and correlation group for a correlated event", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const a = await ingestForCorrelation(db, tenantContext, {
      entityId: "graph-entity",
      occurredAt: at(0),
      evidence: [
        {
          id: "ev-1",
          type: "log",
          source: "app-logs",
          summary: "something happened",
          timestamp: at(0),
          reliabilityScore: 0.9
        }
      ]
    });
    const b = await ingestForCorrelation(db, tenantContext, { entityId: "graph-entity", occurredAt: at(2) });

    await correlateEvent(db, tenantContext, a, { windowMinutes: 15 });
    await correlateEvent(db, tenantContext, b, { windowMinutes: 15 });

    const graph = await getEventGraph(db, tenantContext, a.eventId);
    expect(graph).not.toBeNull();
    expect(graph!.event.eventId).toBe(a.eventId);
    expect(graph!.evidence).toHaveLength(1);
    expect(graph!.relatedEvents.map((e) => e.eventId)).toEqual([b.eventId]);
    expect(graph!.correlationGroup).not.toBeNull();
    expect(graph!.correlationGroup!.eventCount).toBe(2);
    expect(graph!.timelineWindow.length).toBeGreaterThanOrEqual(2);
  });

  it("returns null correlationGroup and empty relatedEvents for an uncorrelated event", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const solo = await ingestForCorrelation(db, tenantContext, { entityId: "lonely-entity", occurredAt: at(0) });
    await correlateEvent(db, tenantContext, solo, { windowMinutes: 15 });

    const graph = await getEventGraph(db, tenantContext, solo.eventId);
    expect(graph!.correlationGroup).toBeNull();
    expect(graph!.relatedEvents).toEqual([]);
  });

  it("returns null for an unknown eventId", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const graph = await getEventGraph(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(graph).toBeNull();
  });
});
