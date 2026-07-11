import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "../testing.js";
import { tenants, systems, events, evidence } from "../schema/index.js";
import { eq } from "drizzle-orm";

describe("database schema (against PGlite, running the real migrations)", () => {
  let cleanup: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("applies migrations and allows a full tenant -> system -> event -> evidence write", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db
      .insert(tenants)
      .values({ name: "Acme Ops", slug: "acme-ops" })
      .returning();
    expect(tenant?.id).toBeTruthy();

    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "checkout-api", edition: "software-operations" })
      .returning();
    expect(system?.id).toBeTruthy();

    const [event] = await db
      .insert(events)
      .values({
        tenantId: tenant!.id,
        systemRecordId: system!.id,
        eventId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        systemId: "checkout-api",
        source: "github-actions",
        edition: "software-operations",
        eventType: "deployment.completed",
        occurredAt: new Date(),
        receivedAt: new Date(),
        severity: "info",
        title: "Deployment completed",
        description: "no errors",
        payload: { version: "1.8.4" },
        tags: ["deployment"]
      })
      .returning();
    expect(event?.id).toBeTruthy();

    await db.insert(evidence).values({
      eventId: event!.id,
      evidenceId: "ev-1",
      tenantId: tenant!.id,
      type: "log",
      source: "app-logs",
      summary: "deployment log line",
      timestamp: new Date(),
      reliabilityScore: 0.9
    });

    const storedEvidence = await db.select().from(evidence).where(eq(evidence.eventId, event!.id));
    expect(storedEvidence).toHaveLength(1);
    expect(storedEvidence[0]?.reliabilityScore).toBeCloseTo(0.9);
  });

  it("enforces the (tenantId, eventId) uniqueness constraint that backs idempotency", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    const [tenant] = await db.insert(tenants).values({ name: "T", slug: "t-uniq" }).returning();
    const [system] = await db
      .insert(systems)
      .values({ tenantId: tenant!.id, systemKey: "sys-1", edition: "software-operations" })
      .returning();

    const eventRow = {
      tenantId: tenant!.id,
      systemRecordId: system!.id,
      eventId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      systemId: "sys-1",
      source: "test",
      edition: "software-operations",
      eventType: "deployment.completed",
      occurredAt: new Date(),
      receivedAt: new Date(),
      severity: "info" as const,
      title: "first",
      description: "first",
      payload: {},
      tags: []
    };

    await db.insert(events).values(eventRow);
    await expect(db.insert(events).values(eventRow)).rejects.toThrow();
  });

  it("rejects an evidence row referencing a non-existent event (FK integrity)", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;

    await expect(
      db.insert(evidence).values({
        eventId: "00000000-0000-0000-0000-000000000000",
        evidenceId: "ev-orphan",
        tenantId: "00000000-0000-0000-0000-000000000000",
        type: "log",
        source: "x",
        summary: "orphan evidence",
        timestamp: new Date(),
        reliabilityScore: 0.5
      })
    ).rejects.toThrow();
  });
});
