import { randomUUID } from "node:crypto";
import { describe, expect, it, afterEach } from "vitest";
import WebSocket from "ws";
import { createTestApp, authHeader, listen } from "./testApp.js";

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

/** Reads chunks off a fetch() SSE response body until `predicate` matches
 *  the accumulated text, or `timeoutMs` elapses. Real integration test
 *  against a real listening server + real socket, not a mock. */
async function readSSEUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  predicate: (buffer: string) => boolean,
  timeoutMs = 4000
): Promise<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    const result = await Promise.race([
      reader.read(),
      new Promise<{ value: undefined; done: false }>((resolve) =>
        setTimeout(() => resolve({ value: undefined, done: false }), Math.min(50, Math.max(1, remaining)))
      )
    ]);
    if (result.value) {
      buffer += decoder.decode(result.value, { stream: true });
      if (predicate(buffer)) return buffer;
    }
    if (result.done) break;
  }
  throw new Error(`timed out waiting for SSE data; buffer so far:\n${buffer}`);
}

describe("GET /api/v1/stream (SSE)", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("streams a live event to a connected client immediately after ingestion", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;
    const address = await listen(app);

    const response = await fetch(`${address}/api/v1/stream`, { headers: authHeader(apiKeyPlaintext) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const reader = response.body!.getReader();

    // Confirms the handler has run past subscribe() before we ingest -
    // otherwise the publish could race ahead of the subscription.
    await readSSEUntil(reader, (buf) => buf.includes(": connected"));

    const event = validEventBody(tenantId);
    const post = await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: event });
    expect(post.statusCode).toBe(201);
    await app.streamProcessor.drain();

    const streamed = await readSSEUntil(reader, (buf) => buf.includes("event: event"));
    expect(streamed).toContain(`"eventId":"${event.eventId}"`);
    expect(streamed).toMatch(/^id: \d+/m);

    await reader.cancel();
  });

  it("supports Last-Event-ID reconnect replay from the ring buffer", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;
    const address = await listen(app);

    const first = await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(tenantId)
    });
    await app.streamProcessor.drain();

    // No subscriber was connected when `first` was ingested, so it only
    // exists in the ring buffer - simulate a client reconnecting with
    // Last-Event-ID: 0 (i.e. "I've seen nothing yet").
    const response = await fetch(`${address}/api/v1/stream`, {
      headers: { ...authHeader(apiKeyPlaintext), "Last-Event-ID": "0" }
    });
    const reader = response.body!.getReader();
    const replayed = await readSSEUntil(reader, (buf) => buf.includes("event: event"));
    expect(replayed).toContain(`"eventId":"${first.json().data.eventId}"`);

    await reader.cancel();
  });

  it("sends heartbeats on the configured interval", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp({ streamHeartbeatIntervalMs: 30 });
    cleanup = close;
    const address = await listen(app);

    const response = await fetch(`${address}/api/v1/stream`, { headers: authHeader(apiKeyPlaintext) });
    const reader = response.body!.getReader();

    const buffer = await readSSEUntil(reader, (buf) => (buf.match(/: heartbeat/g)?.length ?? 0) >= 2, 2000);
    expect(buffer.match(/: heartbeat/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

    await reader.cancel();
  });

  it("rejects a stream request with no credentials", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;
    const address = await listen(app);

    const response = await fetch(`${address}/api/v1/stream`);
    expect(response.status).toBe(401);
  });

  it("authenticates via the ?apiKey= query parameter (browser EventSource cannot set headers)", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;
    const address = await listen(app);

    const response = await fetch(`${address}/api/v1/stream?apiKey=${apiKeyPlaintext}`);
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    await readSSEUntil(reader, (buf) => buf.includes(": connected"));
    await reader.cancel();
  });

  it("only streams events matching the tenant scope, never another tenant's events", async () => {
    const { app, close, tenantId, apiKeyPlaintext, otherTenantApiKeyPlaintext } = await createTestApp();
    cleanup = close;
    const address = await listen(app);

    const response = await fetch(`${address}/api/v1/stream`, { headers: authHeader(otherTenantApiKeyPlaintext) });
    const reader = response.body!.getReader();
    await readSSEUntil(reader, (buf) => buf.includes(": connected"));

    await app.inject({
      method: "POST",
      url: "/api/v1/events",
      headers: authHeader(apiKeyPlaintext),
      payload: validEventBody(tenantId)
    });
    await app.streamProcessor.drain();

    // The other tenant's stream should see nothing but heartbeats/comments
    // within a short window - no "event: event" frame.
    await expect(readSSEUntil(reader, (buf) => buf.includes("event: event"), 300)).rejects.toThrow();

    await reader.cancel();
  });
});

describe("GET /ws/events (WebSocket)", () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  it("streams a live event to a connected WebSocket client", async () => {
    const { app, close, tenantId, apiKeyPlaintext } = await createTestApp();
    cleanup = close;
    const address = await listen(app);
    const wsUrl = address.replace("http://", "ws://");

    const socket = new WebSocket(`${wsUrl}/ws/events`, { headers: authHeader(apiKeyPlaintext) });
    await new Promise<void>((resolve, reject) => {
      socket.once("open", () => resolve());
      socket.once("error", reject);
    });

    const messagePromise = new Promise<Record<string, unknown>>((resolve, reject) => {
      socket.once("message", (data) => {
        try {
          resolve(JSON.parse(data.toString()));
        } catch (err) {
          reject(err);
        }
      });
      setTimeout(() => reject(new Error("timed out waiting for WS message")), 4000);
    });

    const event = validEventBody(tenantId);
    await app.inject({ method: "POST", url: "/api/v1/events", headers: authHeader(apiKeyPlaintext), payload: event });
    await app.streamProcessor.drain();

    const message = await messagePromise;
    expect((message.event as { eventId: string }).eventId).toBe(event.eventId);
    expect(message.replay).toBe(false);

    socket.close();
  });

  it("authenticates via the ?apiKey= query parameter", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp();
    cleanup = close;
    const address = await listen(app);
    const wsUrl = address.replace("http://", "ws://");

    const socket = new WebSocket(`${wsUrl}/ws/events?apiKey=${apiKeyPlaintext}`);
    await new Promise<void>((resolve, reject) => {
      socket.once("open", () => resolve());
      socket.once("error", reject);
    });
    socket.close();
  });

  it("rejects an upgrade with no credentials", async () => {
    const { app, close } = await createTestApp();
    cleanup = close;
    const address = await listen(app);
    const wsUrl = address.replace("http://", "ws://");

    const socket = new WebSocket(`${wsUrl}/ws/events`);
    const failure = await new Promise<{ code?: number }>((resolve) => {
      socket.once("unexpected-response", (_req, res) => resolve({ code: res.statusCode }));
      socket.once("error", () => resolve({}));
    });
    expect(failure.code === 401 || failure.code === undefined).toBe(true);
  });

  it("pings connected clients on the configured heartbeat interval", async () => {
    const { app, close, apiKeyPlaintext } = await createTestApp({ streamHeartbeatIntervalMs: 30 });
    cleanup = close;
    const address = await listen(app);
    const wsUrl = address.replace("http://", "ws://");

    const socket = new WebSocket(`${wsUrl}/ws/events`, { headers: authHeader(apiKeyPlaintext) });
    await new Promise<void>((resolve, reject) => {
      socket.once("open", () => resolve());
      socket.once("error", reject);
    });

    let pingCount = 0;
    socket.on("ping", () => {
      pingCount += 1;
    });

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(pingCount).toBeGreaterThanOrEqual(2);

    socket.close();
  });
});
