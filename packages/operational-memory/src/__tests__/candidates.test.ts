import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { ingestEvent } from "../ingestion.js";
import { findCorrelationCandidates, matchedCorrelationKeys } from "../candidates.js";
import { createTestTenant, buildEventInput } from "./fixtures.js";

describe("findCorrelationCandidates", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("matches events sharing entityId within the time window, excluding the event itself", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const base = new Date("2026-07-11T10:00:00.000Z");
    const a = await ingestEvent(db, tenantContext, buildEventInput({ entityId: "entity-42", occurredAt: base.toISOString() }));
    const b = await ingestEvent(
      db,
      tenantContext,
      buildEventInput({ entityId: "entity-42", occurredAt: new Date(base.getTime() + 5 * 60_000).toISOString() })
    );

    const candidates = await findCorrelationCandidates(db, tenantContext, {
      entityId: "entity-42",
      occurredAt: a.event.occurredAt,
      windowMinutes: 15,
      excludeEventId: a.event.eventId
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.eventId).toBe(b.event.eventId);
  });

  it("does not match events outside the time window", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const base = new Date("2026-07-11T10:00:00.000Z");
    const near = await ingestEvent(db, tenantContext, buildEventInput({ entityId: "entity-99", occurredAt: base.toISOString() }));
    await ingestEvent(
      db,
      tenantContext,
      buildEventInput({ entityId: "entity-99", occurredAt: new Date(base.getTime() + 60 * 60_000).toISOString() })
    );

    // Searching around `near`'s own timestamp, excluding itself - the only
    // other entity-99 event is 60 minutes away, outside the 15-minute
    // window, so it must not be returned.
    const candidates = await findCorrelationCandidates(db, tenantContext, {
      entityId: "entity-99",
      occurredAt: base.toISOString(),
      windowMinutes: 15,
      excludeEventId: near.event.eventId
    });

    expect(candidates).toHaveLength(0);
  });

  it("matches on ANY shared key (deviceId here) even when systemId differs", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const now = new Date().toISOString();
    const a = await ingestEvent(db, tenantContext, buildEventInput({ systemId: "system-a", deviceId: "device-1", occurredAt: now }));
    const b = await ingestEvent(db, tenantContext, buildEventInput({ systemId: "system-b", deviceId: "device-1", occurredAt: now }));

    const candidates = await findCorrelationCandidates(db, tenantContext, {
      deviceId: "device-1",
      occurredAt: now,
      windowMinutes: 15,
      excludeEventId: a.event.eventId
    });

    expect(candidates.map((c) => c.eventId)).toEqual([b.event.eventId]);
  });

  it("never returns another tenant's events", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");

    const now = new Date().toISOString();
    await ingestEvent(db, tenantB, buildEventInput({ entityId: "shared-entity", occurredAt: now }));

    const candidates = await findCorrelationCandidates(db, tenantA, {
      entityId: "shared-entity",
      occurredAt: now,
      windowMinutes: 15
    });

    expect(candidates).toHaveLength(0);
  });

  it("returns an empty array when no correlation keys are provided", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    const candidates = await findCorrelationCandidates(db, tenantContext, {
      occurredAt: new Date().toISOString(),
      windowMinutes: 15
    });
    expect(candidates).toEqual([]);
  });
});

describe("matchedCorrelationKeys", () => {
  it("lists exactly the keys that match between values and a row", () => {
    const matched = matchedCorrelationKeys(
      { systemId: "sys-1", entityId: "ent-1" },
      { systemId: "sys-1", entityId: "different", deviceId: null, sessionId: null, traceId: null, requestId: null, correlationId: null }
    );
    expect(matched).toEqual(["systemId"]);
  });
});
