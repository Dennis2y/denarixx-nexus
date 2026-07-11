import { randomUUID } from "node:crypto";
import type { StoredEvent } from "@denarixx/operational-memory";

export interface StreamFilter {
  systemId?: string;
  severity?: string;
  eventType?: string;
  correlationId?: string;
}

export interface StreamCorrelationInfo {
  groupId: string | null;
  matchedOn: string[];
  mergedGroupIds: string[];
}

/**
 * One message on the live event bus. `seq` is a per-tenant, monotonically
 * increasing sequence number - it is what SSE clients receive as the
 * event's `id:` field and send back as `Last-Event-ID` on reconnect.
 *
 * `correlation` is null when a message is published before the
 * correlation pass has run for it (should not normally happen given the
 * stream processor's ordering, but the type allows for it defensively) -
 * it is never a placeholder for "no correlation found", which is instead
 * represented as `{ groupId: null, matchedOn: [], mergedGroupIds: [] }`.
 */
export interface BroadcastMessage {
  seq: number;
  tenantId: string;
  event: StoredEvent;
  correlation: StreamCorrelationInfo | null;
  publishedAt: string;
  /** True when this message was emitted by the Replay API re-publishing a
   *  historical event rather than by the stream processor handling a fresh
   *  ingestion - lets live subscribers avoid double-counting a replay as a
   *  new occurrence. */
  replay: boolean;
}

type Transport = "sse" | "websocket";

interface Subscriber {
  id: string;
  tenantId: string;
  transport: Transport;
  filter: StreamFilter;
  send: (message: BroadcastMessage) => void;
  onOverflow: () => void;
  outboxSize: number;
}

const RING_BUFFER_SIZE = 500;
const MAX_OUTBOX_PER_SUBSCRIBER = 200;

function matchesFilter(event: StoredEvent, filter: StreamFilter): boolean {
  if (filter.systemId && event.systemId !== filter.systemId) return false;
  if (filter.severity && event.severity !== filter.severity) return false;
  if (filter.eventType && event.eventType !== filter.eventType) return false;
  if (filter.correlationId && event.correlationId !== filter.correlationId) return false;
  return true;
}

/**
 * In-process (single-instance, non-distributed - see docs/architecture.md
 * for the scaling implication) pub/sub for live NEXUS events. Every
 * ingested event, once correlated, is published here exactly once; SSE and
 * WebSocket routes are both just subscribers with a `send` callback.
 *
 * Backpressure: each subscriber has a bounded "in-flight" counter
 * (`outboxSize`). If a subscriber can't keep up - `send` is synchronous
 * here, but a slow network write still leaves data buffered downstream in
 * the OS/socket layer faster than it drains - once its outstanding count
 * exceeds `MAX_OUTBOX_PER_SUBSCRIBER` it is force-unsubscribed via
 * `onOverflow` (which the route uses to actually close the connection).
 * This protects process memory from a single slow consumer without ever
 * blocking publish for the other subscribers.
 *
 * Replay: a bounded per-tenant ring buffer (last `RING_BUFFER_SIZE`
 * messages) lets a reconnecting SSE client recover messages missed during
 * a brief network blip via `Last-Event-ID` / `replaySince`. It is not a
 * durable log - a gap longer than the ring buffer's coverage is not
 * recoverable this way; the Replay API (backed by the real events table)
 * is the durable alternative for that case.
 */
export function createEventBroadcaster() {
  const perTenantSeq = new Map<string, number>();
  const perTenantRingBuffer = new Map<string, BroadcastMessage[]>();
  const subscribers = new Map<string, Subscriber>();

  function nextSeq(tenantId: string): number {
    const next = (perTenantSeq.get(tenantId) ?? 0) + 1;
    perTenantSeq.set(tenantId, next);
    return next;
  }

  function pushToRingBuffer(tenantId: string, message: BroadcastMessage) {
    const buffer = perTenantRingBuffer.get(tenantId) ?? [];
    buffer.push(message);
    if (buffer.length > RING_BUFFER_SIZE) buffer.shift();
    perTenantRingBuffer.set(tenantId, buffer);
  }

  function unsubscribe(id: string) {
    subscribers.delete(id);
  }

  function publish(
    tenantId: string,
    event: StoredEvent,
    correlation: StreamCorrelationInfo | null = null,
    options: { replay?: boolean } = {}
  ): BroadcastMessage {
    const message: BroadcastMessage = {
      seq: nextSeq(tenantId),
      tenantId,
      event,
      correlation,
      publishedAt: new Date().toISOString(),
      replay: options.replay ?? false
    };
    pushToRingBuffer(tenantId, message);

    for (const subscriber of subscribers.values()) {
      if (subscriber.tenantId !== tenantId) continue;
      if (!matchesFilter(event, subscriber.filter)) continue;

      subscriber.outboxSize += 1;
      if (subscriber.outboxSize > MAX_OUTBOX_PER_SUBSCRIBER) {
        subscriber.onOverflow();
        unsubscribe(subscriber.id);
        continue;
      }
      try {
        subscriber.send(message);
      } finally {
        subscriber.outboxSize = Math.max(0, subscriber.outboxSize - 1);
      }
    }

    return message;
  }

  function subscribe(params: {
    tenantId: string;
    transport: Transport;
    filter?: StreamFilter;
    send: (message: BroadcastMessage) => void;
    onOverflow?: () => void;
  }): string {
    const id = randomUUID();
    subscribers.set(id, {
      id,
      tenantId: params.tenantId,
      transport: params.transport,
      filter: params.filter ?? {},
      send: params.send,
      onOverflow: params.onOverflow ?? (() => {}),
      outboxSize: 0
    });
    return id;
  }

  function replaySince(tenantId: string, sinceSeq: number, filter: StreamFilter = {}): BroadcastMessage[] {
    const buffer = perTenantRingBuffer.get(tenantId) ?? [];
    return buffer.filter((m) => m.seq > sinceSeq && matchesFilter(m.event, filter));
  }

  function clientCounts(): { sse: number; websocket: number } {
    let sse = 0;
    let websocket = 0;
    for (const s of subscribers.values()) {
      if (s.transport === "sse") sse += 1;
      else websocket += 1;
    }
    return { sse, websocket };
  }

  return { publish, subscribe, unsubscribe, replaySince, clientCounts };
}

export type EventBroadcaster = ReturnType<typeof createEventBroadcaster>;
