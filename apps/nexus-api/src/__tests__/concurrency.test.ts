import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { schema } from "@denarixx/database";
import { describe, expect, it, afterEach } from "vitest";
import { createTestApp, authHeader } from "./testApp.js";

function validEventBody(tenantId: string, overrides: Record<string, unknown> = {}) {
  return {
    eventId: randomUUID(),
    tenantId,
    systemId: "checkout-api",
    source: "github-actions",
    edition: "software-operations",
    eventType: "deployment.completed",
    occurredAt: new Date().toISOString(),
    severity: "info",
    title: "Deployment completed",
    description: "no errors observed",
    payload: {},
    evidence: [],
    tags: [],
    ...overrides
  };
}

describe("concurrent event ingestion", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("ingests many concurrent distinct events without data loss or corruption", async () => {
    const { app, db, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const CONCURRENCY = 25;
    const bodies = Array.from({ length: CONCURRENCY }, () => validEventBody(tenantId));

    const responses = await Promise.all(
      bodies.map((body) =>
        app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: body })
      )
    );

    for (const response of responses) {
      expect(response.statusCode).toBe(201);
    }

    const storedRows = await db.select().from(schema.events).where(eq(schema.events.tenantId, tenantId));
    expect(storedRows).toHaveLength(CONCURRENCY);

    const storedEventIds = new Set(storedRows.map((r) => r.eventId));
    for (const body of bodies) {
      expect(storedEventIds.has(body.eventId)).toBe(true);
    }
  });

  it("resolves a concurrent race on the same eventId to exactly one stored row (idempotency under concurrency)", async () => {
    const { app, db, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const RACERS = 10;
    const sharedEventId = randomUUID();
    const body = validEventBody(tenantId, { eventId: sharedEventId });

    const responses = await Promise.all(
      Array.from({ length: RACERS }, () =>
        app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: body })
      )
    );

    // Every racer gets a successful response (201 for the winner, 200 for
    // idempotent replays that lost the race) - none should error.
    for (const response of responses) {
      expect([200, 201]).toContain(response.statusCode);
    }
    expect(responses.filter((r) => r.statusCode === 201)).toHaveLength(1);

    const storedRows = await db
      .select()
      .from(schema.events)
      .where(and(eq(schema.events.tenantId, tenantId), eq(schema.events.eventId, sharedEventId)));
    expect(storedRows).toHaveLength(1);
  });

  it("processes concurrently-ingested, correlation-related events without crashing, losing events, or duplicating group membership", async () => {
    const { app, db, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const entityId = "concurrent-entity";
    const CONCURRENCY = 8;
    const bodies = Array.from({ length: CONCURRENCY }, (_, i) =>
      validEventBody(tenantId, { entityId, occurredAt: new Date(Date.now() + i * 1000).toISOString() })
    );

    const responses = await Promise.all(
      bodies.map((body) =>
        app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: body })
      )
    );
    for (const response of responses) {
      expect(response.statusCode).toBe(201);
    }

    await app.streamProcessor.drain();

    const storedRows = await db.select().from(schema.events).where(eq(schema.events.tenantId, tenantId));
    expect(storedRows).toHaveLength(CONCURRENCY);

    const membershipRows = await db
      .select()
      .from(schema.correlationGroupEvents)
      .where(eq(schema.correlationGroupEvents.tenantId, tenantId));

    // No event should ever gain two membership rows (that would mean a
    // double-insert bug), regardless of how many groups it landed in.
    const membershipCountByEvent = new Map<string, number>();
    for (const row of membershipRows) {
      membershipCountByEvent.set(row.eventId, (membershipCountByEvent.get(row.eventId) ?? 0) + 1);
    }
    for (const count of membershipCountByEvent.values()) {
      expect(count).toBe(1);
    }

    // NOTE ON CONCURRENCY AND CORRELATION CORRECTNESS: correlateEvent (see
    // packages/incident-intelligence/src/correlate.ts) is correct for
    // sequential/serialized processing, including out-of-order and
    // repeated calls, and merges bridged groups deterministically. Under
    // true *concurrent* processing (multiple in-flight transactions
    // evaluating overlapping candidate sets before any of them commit),
    // it is possible - with a real multi-connection Postgres server - for
    // two workers to each conclude "no existing group" for what should
    // become one group, producing more than one group that never gets a
    // later bridging event to merge them. This is a known limitation of
    // the current design (no cross-transaction locking on the
    // correlation-key space) and is out of scope for Phase 3
    // infrastructure; a stronger guarantee would need e.g. a
    // per-tenant/per-key advisory lock around the candidate-lookup +
    // group-write sequence. This test therefore only asserts the strong
    // invariants above (no data loss, no duplicate membership rows) and,
    // below, that at least one group formed - not that exactly one did.
    //
    // In this sandbox, PGlite itself has no real multi-connection
    // concurrency (all "concurrent" queries are actually serialized
    // through its single WASM connection), so in practice this usually
    // still converges on a single group - but that is an artifact of the
    // test database, not a guarantee this test should encode.
    const groups = await db.select().from(schema.correlationGroups).where(eq(schema.correlationGroups.tenantId, tenantId));
    expect(groups.length).toBeGreaterThanOrEqual(1);
    const totalGroupedEvents = groups.reduce((sum, g) => sum + g.eventCount, 0);
    expect(totalGroupedEvents).toBe(CONCURRENCY);
  });
});
