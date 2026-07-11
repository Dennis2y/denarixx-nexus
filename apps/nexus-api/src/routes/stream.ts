import type { FastifyPluginAsync } from "fastify";
import type { WebSocket } from "@fastify/websocket";
import type { BroadcastMessage, StreamFilter } from "../lib/eventBroadcaster.js";

const DEFAULT_HEARTBEAT_INTERVAL_MS = 15_000;

function filterFromQuery(query: unknown): StreamFilter {
  const q = (query ?? {}) as Record<string, string | undefined>;
  return {
    systemId: q.systemId || undefined,
    severity: q.severity || undefined,
    eventType: q.eventType || undefined,
    correlationId: q.correlationId || undefined
  };
}

/**
 * The Live Event Bus: Server-Sent Events at GET /api/v1/stream and
 * WebSocket at GET /ws/events. Both are thin transports over the same
 * in-process EventBroadcaster (lib/eventBroadcaster.ts) - neither route
 * contains any correlation or business logic, only connection lifecycle
 * (auth is handled upstream by the shared auth plugin), subscription,
 * heartbeat, and cleanup.
 *
 * Reconnect / replay: SSE clients that reconnect send back the last `id:`
 * they received as the `Last-Event-ID` header (this is native EventSource
 * behavior, not something NEXUS has to implement client-side); this route
 * replays anything still in the broadcaster's per-tenant ring buffer ahead
 * of resuming the live subscription, so a brief network blip does not
 * silently drop messages. The WebSocket transport does not have an
 * equivalent standard reconnect protocol, so it does not attempt replay -
 * a WS client that needs gap recovery should call the Replay API instead.
 */
export interface StreamRoutesOptions {
  /** Overridable for tests - production keeps the default 15s cadence. */
  heartbeatIntervalMs?: number;
}

export const streamRoutes: FastifyPluginAsync<StreamRoutesOptions> = async (app, opts) => {
  const heartbeatIntervalMs = opts.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;

  app.get("/api/v1/stream", async (request, reply) => {
    const filter = filterFromQuery(request.query);
    const tenantId = request.tenant.tenantId;

    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    reply.raw.write(": connected\n\n");

    const writeMessage = (message: BroadcastMessage) => {
      reply.raw.write(`id: ${message.seq}\n`);
      reply.raw.write(`event: ${message.replay ? "replay" : "event"}\n`);
      reply.raw.write(`data: ${JSON.stringify(message)}\n\n`);
    };

    const lastEventIdHeader = request.headers["last-event-id"];
    const lastEventId = typeof lastEventIdHeader === "string" ? Number(lastEventIdHeader) : NaN;
    if (Number.isFinite(lastEventId)) {
      for (const missed of app.broadcaster.replaySince(tenantId, lastEventId, filter)) {
        writeMessage(missed);
      }
    }

    let closed = false;
    const subscriberId = app.broadcaster.subscribe({
      tenantId,
      transport: "sse",
      filter,
      send: writeMessage,
      onOverflow: () => {
        if (!closed) {
          closed = true;
          reply.raw.end();
        }
      }
    });

    const heartbeat = setInterval(() => {
      reply.raw.write(": heartbeat\n\n");
    }, heartbeatIntervalMs);

    const cleanup = () => {
      closed = true;
      clearInterval(heartbeat);
      app.broadcaster.unsubscribe(subscriberId);
    };
    request.raw.on("close", cleanup);
    request.raw.on("error", cleanup);
  });

  app.get("/ws/events", { websocket: true }, (socket: WebSocket, request) => {
    const filter = filterFromQuery(request.query);
    const tenantId = request.tenant.tenantId;

    const send = (message: BroadcastMessage) => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify(message));
      }
    };

    const subscriberId = app.broadcaster.subscribe({
      tenantId,
      transport: "websocket",
      filter,
      send,
      onOverflow: () => {
        socket.close(1013, "backpressure: too many buffered messages");
      }
    });

    const heartbeat = setInterval(() => {
      if (socket.readyState === socket.OPEN) {
        socket.ping();
      }
    }, heartbeatIntervalMs);

    const cleanup = () => {
      clearInterval(heartbeat);
      app.broadcaster.unsubscribe(subscriberId);
    };
    socket.on("close", cleanup);
    socket.on("error", cleanup);
  });
};
