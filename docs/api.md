# API

Base URL (local dev): `http://localhost:4000`

## Response envelope

Every endpoint returns one of these two shapes - never a bare array or a
raw error string:

```ts
interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
}
```

Every response also carries an `x-request-id` header, echoed from the
request if the caller supplied one. Use it to correlate a client-visible
error with the corresponding structured server log line.

## Implemented in Phase 1

### `GET /health`

Liveness check - does not touch the database. Unauthenticated.

```json
{ "success": true, "data": { "status": "ok", "uptimeSeconds": 42 } }
```

### `GET /ready`

Readiness check. Unauthenticated. Runs a real `SELECT 1` against the
database (as of Phase 2) - `checks.database` is `"ok"` or `"failed"`, and
overall `status` is `"ready"` or `"degraded"` accordingly.

```json
{
  "success": true,
  "data": { "status": "ready", "checks": { "process": "ok", "database": "ok" } }
}
```

## Implemented in Phase 2 (Event Gateway)

Every route below (except `/health` and `/ready`) requires
`Authorization: Bearer <api-key>`. The key resolves to a `{ tenantId,
apiKeyId }` context; the mechanism is abstracted behind
`resolveApiKey` in `@denarixx/operational-memory` so real auth can replace
it later without changing any route handler. An unknown/revoked/missing
key returns `401 UNAUTHORIZED`.

`tenantId` in a submitted event body **must** match the authenticated
tenant - a mismatch is rejected with `400 TENANT_MISMATCH` rather than
silently trusting the body or silently overwriting it.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/events` | Submit one event. Idempotent on `eventId`. |
| `POST` | `/api/v1/events/batch` | Submit an array of events (all-or-nothing, one transaction). |
| `GET` | `/api/v1/events` | List events. Filters: `systemId`, `severity`, `source`, `eventType`, `correlationId`, `occurredFrom`/`occurredTo`. Paginated (`page`, `pageSize`). |
| `GET` | `/api/v1/events/:eventId` | Retrieve one event with its evidence. |

`GET /api/v1/stream` (SSE) is deferred - not implemented in Phase 2.

### `POST /api/v1/events`

```bash
curl -X POST http://localhost:4000/api/v1/events \
  -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "eventId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "tenantId": "<your tenant id>",
    "systemId": "checkout-api",
    "source": "github-actions",
    "edition": "software-operations",
    "eventType": "deployment.completed",
    "occurredAt": "2026-07-11T09:00:00.000Z",
    "severity": "info",
    "title": "Deployment 1.8.4 completed",
    "description": "Deployment finished with no errors.",
    "payload": { "version": "1.8.4" },
    "evidence": [],
    "tags": ["deployment"]
  }'
```

- New event -> `201`, body is `ApiSuccess<StoredEvent>`.
- Same `eventId` submitted again (by the same tenant) -> `200`,
  `meta.idempotent: true`, and the *originally stored* event is returned -
  no new row is created. This is a database-level guarantee (a unique
  `(tenantId, eventId)` index), not just an application-level check.
- Malformed body -> `400 VALIDATION_ERROR` with every failing field listed
  in `error.details`; the payload and issues are stored in
  `validation_failures` for audit purposes, and nothing is written to
  `events`.
- `tenantId` in the body not matching the authenticated tenant -> `400
  TENANT_MISMATCH`.

### `POST /api/v1/events/batch`

Same shape as above but the body is a JSON array (1-100 events). If *any*
item fails validation or has a mismatched `tenantId`, the entire batch is
rejected (`400`) and nothing is persisted - this is a deliberate
all-or-nothing design, not partial application. A repeated `eventId`
*within* the same batch is treated as an idempotent replay of the first
occurrence, the same as a duplicate across separate requests.

### `GET /api/v1/events`

```bash
curl -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  "http://localhost:4000/api/v1/events?severity=critical&page=1&pageSize=20"
```

Response is `ApiSuccess<StoredEvent[]>` with `meta.pagination = { page,
pageSize, totalItems, totalPages }`.

### `GET /api/v1/events/:eventId`

`:eventId` is the producer-supplied event id from the original submission
(not an internal database id). Returns `404` if the event does not exist
*or* belongs to a different tenant - the two cases are intentionally
indistinguishable to the caller.

`GET /api/v1/stream` (SSE) - implemented in Phase 3, see below.

## Known limitations (Phase 2)

- The `Idempotency-Key` header is accepted and stored alongside the event,
  but `eventId` (not the header) is the operative idempotency key. A
  header-only dedup path across two different `eventId`s is not
  implemented in Phase 2.
- No rate limiting is enforced yet (the architecture is rate-limit-ready:
  every request already carries a resolved tenant + request id).

## Implemented in Phase 3 (streaming, correlation, replay, metrics)

Everything below shares the same envelope/pagination/auth conventions as
Phase 2. All routes require `Authorization: Bearer <api-key>` **except**
`/api/v1/metrics`, which is unauthenticated like `/health`/`/ready`.

`GET /api/v1/events` and `GET /api/v1/events/replay` also gained two more
filters in Phase 3: `entityId` and `correlationGroupId`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/stream` | Server-Sent Events live feed. Filters: `systemId`, `severity`, `eventType`, `correlationId` (query params). |
| `GET` | `/ws/events` | WebSocket live feed. Same filters and payload shape as SSE. |
| `GET` | `/api/v1/events/replay` | Re-reads durably-stored events by `systemId` / `correlationGroupId` / `occurredFrom`+`occurredTo` (at least one required). `republish=true` also re-publishes the page onto the live bus, tagged `replay: true`. |
| `GET` | `/api/v1/correlation-groups` | Lists this tenant's correlation groups. Filters: `status` (`active`/`closed`, derived from recency - not a stored state machine). |
| `GET` | `/api/v1/correlation-groups/:groupId` | One group plus its member events, chronologically ordered. |
| `GET` | `/api/v1/events/:eventId/graph` | Event → evidence → related events → correlation group → nearby timeline window, composed in one call. |
| `GET` | `/api/v1/timeline` | Ordered, paginated event timeline. Requires `systemId` or a comma-separated `eventIds` list. Optional `around`/`before`/`after` + `windowMinutes`. |
| `GET` | `/api/v1/metrics` | Unauthenticated. Real, measured process metrics - see below. |

### Authentication for `/api/v1/stream` and `/ws/events`

Browsers' `EventSource` and `WebSocket` APIs cannot set custom request
headers, so both routes additionally accept `?apiKey=<key>` as a fallback
when the `Authorization` header is absent. Server-to-server and CLI
clients should still prefer the header; the query parameter exists purely
for browser compatibility (see `plugins/auth.ts`).

### Live event bus (`/api/v1/stream`, `/ws/events`)

Both transports are subscribers over the same in-process
`EventBroadcaster` (`apps/nexus-api/src/lib/eventBroadcaster.ts`). A
message looks like:

```json
{
  "seq": 42,
  "tenantId": "...",
  "event": { "...": "the full StoredEvent" },
  "correlation": { "groupId": "...", "matchedOn": ["entityId"], "mergedGroupIds": [] },
  "publishedAt": "2026-07-11T09:00:03.120Z",
  "replay": false
}
```

`correlation` is `{ groupId: null, matchedOn: [], mergedGroupIds: [] }`
when nothing correlated it, and `null` only if correlation itself errored
(the event is still published so live subscribers never miss it).

- **Heartbeat**: both transports emit an idle keep-alive on a fixed
  interval (SSE: a `: heartbeat` comment line; WebSocket: a ping frame) so
  proxies/load balancers don't time out an otherwise-quiet connection.
- **Reconnect / replay**: SSE clients that reconnect send back
  `Last-Event-ID` (native `EventSource` behavior); the server replays
  anything still in a bounded per-tenant ring buffer (last 500 messages)
  ahead of resuming the live subscription. This is *not* a durable log - a
  gap wider than the ring buffer isn't recoverable this way; use
  `/api/v1/events/replay` (backed by the real `events` table) for that.
  WebSocket has no equivalent standard reconnect protocol and does not
  attempt replay.
- **Backpressure**: each subscriber has a bounded outstanding-message
  counter; a subscriber that falls too far behind is disconnected (SSE:
  response ended; WebSocket: closed with code `1013`) rather than allowed
  to grow this process's memory without bound.

### Metrics (`GET /api/v1/metrics`)

```json
{
  "success": true,
  "data": {
    "uptimeSeconds": 3600,
    "eventsIngestedTotal": 128,
    "eventsIngestedPerSecond": 0.4,
    "correlationsProcessedTotal": 128,
    "correlationsProcessedPerSecond": 0.4,
    "droppedQueueJobsTotal": 0,
    "queueDepth": 0,
    "streamClients": { "sse": 2, "websocket": 1, "total": 3 },
    "avgIngestionLatencyMs": 3.2,
    "avgProcessingLatencyMs": 5.8
  }
}
```

Every field is a direct, measured counter/gauge/rolling-average computed
in this process - nothing here is inferred, modeled, or aggregated across
a fleet. See "Scaling limitation" in `architecture.md`.

## Known limitations (Phase 3)

- The live event bus, stream processor, and metrics are all **in-process
  and single-instance**. Running more than one `nexus-api` replica means
  each has its own independent stream bus, queue, and metrics - a client
  connected to replica A never sees an event ingested via replica B. See
  `architecture.md` for what a distributed version would need.
- Correlation is only guaranteed correct under **serialized** processing
  (including out-of-order and repeated calls - see
  `packages/incident-intelligence/src/correlate.ts`). Under true
  concurrent processing against a real multi-connection Postgres, two
  workers evaluating overlapping candidates before either commits could
  each conclude "no existing group," producing two groups that only merge
  later if a bridging event arrives. There is no cross-transaction locking
  on the correlation-key space yet to prevent this.
- The stream processor's backpressure strategy is drop-oldest-on-full for
  its own internal queue (correlate+publish), never for ingestion itself -
  `POST /api/v1/events` always succeeds and is always durable regardless
  of how far behind correlation has fallen.

## Planned for later phases

Risk (`/api/v1/risks`), Decisions (`/api/v1/recommendations`,
including accept/reject/complete actions), Trust
(`/api/v1/trust/:subjectType/:subjectId`), Incidents
(`/api/v1/incidents`), and Systems
(`/api/v1/systems`) endpoints follow the same envelope, pagination, and
auth pattern. They will be documented here as they're implemented, with an
OpenAPI document generated from the Fastify schemas rather than hand
maintained separately.
