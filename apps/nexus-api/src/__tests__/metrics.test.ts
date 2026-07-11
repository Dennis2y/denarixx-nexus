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

describe("GET /api/v1/metrics", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("is reachable without an Authorization header, like /health", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;

    const response = await app.inject({ method: "GET", url: "/api/v1/metrics" });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data).toMatchObject({
      eventsIngestedTotal: 0,
      correlationsProcessedTotal: 0,
      droppedQueueJobsTotal: 0,
      queueDepth: 0,
      streamClients: { sse: 0, websocket: 0, total: 0 }
    });
  });

  it("reflects real ingestion and correlation counters after events flow through the pipeline", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;

    const entityId = "metrics-entity";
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

    const response = await app.inject({ method: "GET", url: "/api/v1/metrics" });
    const body = response.json();
    expect(body.data.eventsIngestedTotal).toBe(2);
    expect(body.data.correlationsProcessedTotal).toBe(2);
    expect(body.data.avgIngestionLatencyMs).not.toBeNull();
    expect(body.data.avgProcessingLatencyMs).not.toBeNull();
  });
});
