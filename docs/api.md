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

## Known limitations (Phase 2)

- The `Idempotency-Key` header is accepted and stored alongside the event,
  but `eventId` (not the header) is the operative idempotency key. A
  header-only dedup path across two different `eventId`s is not
  implemented in Phase 2.
- No rate limiting is enforced yet (the architecture is rate-limit-ready:
  every request already carries a resolved tenant + request id).

## Planned for later phases

Risk (`/api/v1/risks`), Decisions (`/api/v1/recommendations`,
including accept/reject/complete actions), Trust
(`/api/v1/trust/:subjectType/:subjectId`), Incidents
(`/api/v1/incidents`, `/api/v1/incidents/:id/timeline`), and Systems
(`/api/v1/systems`) endpoints follow the same envelope, pagination, and
auth pattern. They will be documented here as they're implemented, with an
OpenAPI document generated from the Fastify schemas rather than hand
maintained separately.
