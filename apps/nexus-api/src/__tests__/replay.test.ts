import { randomUUID } from "node:crypto";
import { describe, expect, it, afterEach } from "vitest";
import { createTestApp, authHeader } from "./testApp.js";
import type { BroadcastMessage } from "../lib/eventBroadcaster.js";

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

describe("GET /api/v1/events/replay", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("requires at least one of systemId, correlationGroupId, or a time range", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/events/replay",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(400);
  });

  it("replays already-ingested events filtered by systemId", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const a = validEventBody(tenantId, { systemId: "payments-api" });
    const b = validEventBody(tenantId, { systemId: "checkout-api" });
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: a });
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: b });
    await app.streamProcessor.drain();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/events/replay?systemId=payments-api",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].eventId).toBe(a.eventId);
    expect(body.meta.republished).toBe(false);
  });

  it("replays by correlationGroupId", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const entityId = "replay-entity";
    const a = validEventBody(tenantId, { entityId });
    const b = validEventBody(tenantId, { entityId, occurredAt: new Date(Date.now() + 60_000).toISOString() });
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: a });
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: b });
    await app.streamProcessor.drain();

    const groups = await app.inject({ method: "GET", url: "/api/v1/correlation-groups", headers: authHeader(apiKeyPlaintext) });
    const groupId = groups.json().data[0].id;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/events/replay?correlationGroupId=${groupId}`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(200);
    const eventIds = response.json().data.map((e: { eventId: string }) => e.eventId).sort();
    expect(eventIds).toEqual([a.eventId, b.eventId].sort());
  });

  it("republish=true re-publishes the replayed events onto the live bus tagged replay:true, without touching correlation", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const a = validEventBody(tenantId, { systemId: "orders-api" });
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: a });
    await app.streamProcessor.drain();

    const received: BroadcastMessage[] = [];
    const subscriberId = app.broadcaster.subscribe({
      tenantId,
      transport: "sse",
      send: (message) => received.push(message)
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/events/replay?systemId=orders-api&republish=true",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().meta.republished).toBe(true);

    app.broadcaster.unsubscribe(subscriberId);

    expect(received).toHaveLength(1);
    expect(received[0]?.replay).toBe(true);
    expect(received[0]?.event.eventId).toBe(a.eventId);
  });

  it("never replays another tenant's events", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(tenantId, { systemId: "shared-name-api" })
    });
    await app.streamProcessor.drain();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/events/replay?systemId=shared-name-api",
      headers: authHeader(otherTenantApiKeyPlaintext)
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toHaveLength(0);
  });
});
