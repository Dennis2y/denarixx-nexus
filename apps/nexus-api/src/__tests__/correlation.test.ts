import { randomUUID } from "node:crypto";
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

describe("correlation-groups / timeline / graph routes", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("correlates two ingested events (via the stream processor) and exposes them through every read route", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const entityId = "order-42";
    const a = validEventBody(tenantId, { entityId, occurredAt: new Date(Date.now()).toISOString() });
    const b = validEventBody(tenantId, { entityId, occurredAt: new Date(Date.now() + 60_000).toISOString() });

    const postA = await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: a });
    const postB = await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: b });
    expect(postA.statusCode).toBe(201);
    expect(postB.statusCode).toBe(201);

    // Ingestion enqueues correlation asynchronously (see lib/streamProcessor.ts)
    // rather than blocking the response - wait for the queue to drain before
    // asserting on correlation state.
    await app.streamProcessor.drain();

    const listResponse = await app.inject({
      method: "GET",
      url: "/api/v1/correlation-groups",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(listResponse.statusCode).toBe(200);
    const listBody = listResponse.json();
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0].eventCount).toBe(2);
    const groupId: string = listBody.data[0].id;

    const detailResponse = await app.inject({
      method: "GET",
      url: `/api/v1/correlation-groups/${groupId}`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(detailResponse.statusCode).toBe(200);
    const detailBody = detailResponse.json();
    expect(detailBody.data.events).toHaveLength(2);
    expect(detailBody.data.events[0].eventId).toBe(a.eventId);
    expect(detailBody.data.events[1].eventId).toBe(b.eventId);

    const graphResponse = await app.inject({
      method: "GET",
      url: `/api/v1/events/${a.eventId}/graph`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(graphResponse.statusCode).toBe(200);
    const graphBody = graphResponse.json();
    expect(graphBody.data.event.eventId).toBe(a.eventId);
    expect(graphBody.data.correlationGroup.id).toBe(groupId);
    expect(graphBody.data.relatedEvents.map((e: { eventId: string }) => e.eventId)).toEqual([b.eventId]);

    const timelineResponse = await app.inject({
      method: "GET",
      url: "/api/v1/timeline?systemId=checkout-api&page=1&pageSize=20",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(timelineResponse.statusCode).toBe(200);
    const timelineBody = timelineResponse.json();
    expect(timelineBody.data.map((e: { eventId: string }) => e.eventId)).toEqual([a.eventId, b.eventId]);
  });

  it("returns 404 for an unknown correlation group id", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/correlation-groups/00000000-0000-0000-0000-000000000000",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(404);
  });

  it("returns 404 for an event graph on an unknown eventId", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/events/${randomUUID()}/graph`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(404);
  });

  it("does not correlate a solo event with nothing else in its window", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const solo = validEventBody(tenantId, { entityId: "lonely-entity" });
    const post = await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: solo });
    expect(post.statusCode).toBe(201);

    await app.streamProcessor.drain();

    const graphResponse = await app.inject({
      method: "GET",
      url: `/api/v1/events/${solo.eventId}/graph`,
      headers: authHeader(apiKeyPlaintext)
    });
    expect(graphResponse.statusCode).toBe(200);
    const graphBody = graphResponse.json();
    expect(graphBody.data.correlationGroup).toBeNull();
    expect(graphBody.data.relatedEvents).toEqual([]);
  });

  it("requires either systemId or eventIds for /api/v1/timeline", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/timeline",
      headers: authHeader(apiKeyPlaintext)
    });
    expect(response.statusCode).toBe(400);
  });

  it("never returns another tenant's correlation groups", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const entityId = "cross-tenant-entity";
    await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(tenantId, { entityId })
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(tenantId, { entityId, occurredAt: new Date(Date.now() + 60_000).toISOString() })
    });
    await app.streamProcessor.drain();

    const otherTenantList = await app.inject({
      method: "GET",
      url: "/api/v1/correlation-groups",
      headers: authHeader(otherTenantApiKeyPlaintext)
    });
    expect(otherTenantList.statusCode).toBe(200);
    expect(otherTenantList.json().data).toHaveLength(0);
  });
});
