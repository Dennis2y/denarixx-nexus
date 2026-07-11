import { describe, expect, it, afterEach } from "vitest";
import { createTestDatabase } from "@denarixx/database/testing";
import { ingestEvent } from "../ingestion.js";
import { listEvents, getEventById } from "../queries.js";
import { createTestTenant, buildEventInput } from "./fixtures.js";

describe("listEvents", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("filters by severity, systemId, and eventType", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    await ingestEvent(db, tenantContext, buildEventInput({ severity: "critical", systemId: "db-primary", eventType: "db.connection_exhaustion" }));
    await ingestEvent(db, tenantContext, buildEventInput({ severity: "info", systemId: "checkout-api", eventType: "deployment.completed" }));

    const criticalOnly = await listEvents(db, tenantContext, { page: 1, pageSize: 20, severity: "critical" });
    expect(criticalOnly.items).toHaveLength(1);
    expect(criticalOnly.items[0]?.systemId).toBe("db-primary");

    const bySystem = await listEvents(db, tenantContext, { page: 1, pageSize: 20, systemId: "checkout-api" });
    expect(bySystem.items).toHaveLength(1);
    expect(bySystem.items[0]?.eventType).toBe("deployment.completed");
  });

  it("filters by correlationId and by occurredAt range", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    await ingestEvent(db, tenantContext, buildEventInput({ correlationId: "corr-1", occurredAt: "2026-01-01T00:00:00.000Z" }));
    await ingestEvent(db, tenantContext, buildEventInput({ correlationId: "corr-2", occurredAt: "2026-06-01T00:00:00.000Z" }));

    const byCorrelation = await listEvents(db, tenantContext, { page: 1, pageSize: 20, correlationId: "corr-1" });
    expect(byCorrelation.items).toHaveLength(1);

    const byRange = await listEvents(db, tenantContext, {
      page: 1,
      pageSize: 20,
      occurredFrom: "2026-05-01T00:00:00.000Z",
      occurredTo: "2026-07-01T00:00:00.000Z"
    });
    expect(byRange.items).toHaveLength(1);
    expect(byRange.items[0]?.correlationId).toBe("corr-2");
  });

  it("paginates results and reports accurate pagination metadata", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);

    for (let i = 0; i < 5; i += 1) {
      await ingestEvent(db, tenantContext, buildEventInput());
    }

    const pageOne = await listEvents(db, tenantContext, { page: 1, pageSize: 2 });
    expect(pageOne.items).toHaveLength(2);
    expect(pageOne.pagination).toEqual({ page: 1, pageSize: 2, totalItems: 5, totalPages: 3 });

    const pageThree = await listEvents(db, tenantContext, { page: 3, pageSize: 2 });
    expect(pageThree.items).toHaveLength(1);
  });

  it("never returns another tenant's events", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext: tenantA } = await createTestTenant(db, "Tenant A");
    const { tenantContext: tenantB } = await createTestTenant(db, "Tenant B");

    await ingestEvent(db, tenantA, buildEventInput());
    await ingestEvent(db, tenantB, buildEventInput());

    const resultsForA = await listEvents(db, tenantA, { page: 1, pageSize: 20 });
    expect(resultsForA.items).toHaveLength(1);
    expect(resultsForA.pagination.totalItems).toBe(1);
  });
});

describe("getEventById", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("returns null for an unknown eventId", async () => {
    const { db, close } = await createTestDatabase();
    cleanup = close;
    const { tenantContext } = await createTestTenant(db);
    const result = await getEventById(db, tenantContext, "00000000-0000-0000-0000-000000000000");
    expect(result).toBeNull();
  });
});
