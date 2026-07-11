import { randomUUID } from "node:crypto";
import { describe, expect, it, afterEach } from "vitest";
import { schema } from "@denarixx/database";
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
    payload: { version: "1.8.4" },
    evidence: [],
    tags: ["deployment"],
    ...overrides
  };
}

describe("POST /api/v1/events", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("rejects a request with no Authorization header", async () => {
    const { app, close, tenantId } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/events",
      payload: validEventBody(tenantId)
    });
    expect(response.statusCode).toBe(401);
  });

  it("accepts a well-formed event and returns 201 with the stored shape", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const body = validEventBody(tenantId, {
      evidence: [
        {
          id: "ev-1",
          type: "log",
          source: "app-logs",
          summary: "deploy log line",
          timestamp: new Date().toISOString(),
          reliabilityScore: 0.9
        }
      ]
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: body
    });

    expect(response.statusCode).toBe(201);
    const parsed = response.json();
    expect(parsed.success).toBe(true);
    expect(parsed.data.eventId).toBe(body.eventId);
    expect(parsed.data.evidence).toHaveLength(1);
    expect(parsed.meta?.idempotent).toBeUndefined();
  });

  it("replays an already-ingested event idempotently (200, not a new row)", async () => {
    const { app, close, db, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const body = validEventBody(tenantId);
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: body });
    const second = await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: body
    });

    expect(second.statusCode).toBe(200);
    expect(second.json().meta.idempotent).toBe(true);

    const rows = await db.select().from(schema.events);
    expect(rows).toHaveLength(1);
  });

  it("rejects a malformed event with 400 and records it in validation_failures without touching events", async () => {
    const { app, close, db, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const malformed = validEventBody(tenantId, { severity: "not-a-real-severity" });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: malformed
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");

    const eventRows = await db.select().from(schema.events);
    expect(eventRows).toHaveLength(0);

    const failureRows = await db.select().from(schema.validationFailures);
    expect(failureRows).toHaveLength(1);
  });

  it("rejects a body whose tenantId does not match the authenticated tenant", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(randomUUID())
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("TENANT_MISMATCH");
  });
});

describe("POST /api/v1/events/batch", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("ingests a batch of valid events", async () => {
    const { app, close, db, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/events/batch",
      headers: authHeader(apiKeyPlaintext),
      payload: [validEventBody(tenantId), validEventBody(tenantId), validEventBody(tenantId)]
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().data).toHaveLength(3);

    const rows = await db.select().from(schema.events);
    expect(rows).toHaveLength(3);
  });

  it("rejects the whole batch (all-or-nothing) if any item fails validation", async () => {
    const { app, close, db, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/events/batch",
      headers: authHeader(apiKeyPlaintext),
      payload: [validEventBody(tenantId), validEventBody(tenantId, { title: "" })]
    });

    expect(response.statusCode).toBe(400);
    const rows = await db.select().from(schema.events);
    expect(rows).toHaveLength(0);
  });
});

describe("GET /api/v1/events", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("lists only the authenticated tenant's events, filtered and paginated", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(tenantId, { severity: "critical", systemId: "db-primary" })
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(tenantId, { severity: "info", systemId: "checkout-api" })
    });

    const listResponse = await app.inject({
      method: "GET",
      url: "/api/v1/events?severity=critical",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(listResponse.statusCode).toBe(200);
    const listBody = listResponse.json();
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0].systemId).toBe("db-primary");
    expect(listBody.meta.pagination.totalItems).toBe(1);

    const otherTenantView = await app.inject({
      method: "GET",
      url: "/api/v1/events",
      headers: authHeader(otherTenantApiKeyPlaintext)
    });
    expect(otherTenantView.json().data).toHaveLength(0);
  });

  it("returns 400 for an invalid query parameter", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/events?severity=not-a-severity",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("GET /api/v1/events/:eventId", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("retrieves a stored event with its evidence", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const body = validEventBody(tenantId);
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: body });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/events/${body.eventId}`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data.eventId).toBe(body.eventId);
  });

  it("returns 404 for an unknown eventId", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/events/${randomUUID()}`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(404);
  });

  it("returns 404 (not another tenant's event) when a different tenant requests it", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const body = validEventBody(tenantId);
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: body });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/events/${body.eventId}`,
      headers: authHeader(otherTenantApiKeyPlaintext)
    });
    expect(response.statusCode).toBe(404);
  });
});
