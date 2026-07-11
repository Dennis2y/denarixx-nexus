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

Liveness check - does not touch the database.

```json
{ "success": true, "data": { "status": "ok", "uptimeSeconds": 42 } }
```

### `GET /ready`

Readiness check. `checks.database` is `"unknown"` until Phase 2 wires a
real connection-pool probe; once wired, it becomes `"ok"` or `"failed"` and
overall `status` becomes `"ready"` or `"degraded"` accordingly.

```json
{
  "success": true,
  "data": { "status": "degraded", "checks": { "process": "ok", "database": "unknown" } }
}
```

## Planned for Phase 2 (Event Gateway)

Authentication for all routes below is a development API-key mechanism:
send `Authorization: Bearer <api-key>`. The key resolves to a
`TenantContext`; the mechanism is abstracted behind an interface so it can
be replaced with real auth later without changing route handlers.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/events` | Submit one `NexusEvent`. Supports an `Idempotency-Key` header. |
| `POST` | `/api/v1/events/batch` | Submit an array of `NexusEvent`s in one request. |
| `GET` | `/api/v1/events` | List events. Filters: `systemId`, `severity`, `source`, `eventType`, `from`/`to`, `correlationId`. Paginated. |
| `GET` | `/api/v1/events/:eventId` | Retrieve one event with its evidence. |
| `GET` | `/api/v1/stream` | Server-Sent Events stream of newly processed events. |

Example request (illustrative - not yet implemented):

```bash
curl -X POST http://localhost:4000/api/v1/events \
  -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: 8f14e45f-...\
  -d '{
    "eventId": "b3f1...",
    "tenantId": "...",
    "systemId": "...",
    "source": "github-actions",
    "edition": "software-operations",
    "eventType": "deployment.completed",
    "occurredAt": "2026-07-11T09:00:00Z",
    "receivedAt": "2026-07-11T09:00:01Z",
    "severity": "info",
    "title": "Deployment 1.8.4 completed",
    "description": "...",
    "payload": { "version": "1.8.4" },
    "evidence": [],
    "tags": ["deployment"]
  }'
```

## Planned for later phases

Risk (`/api/v1/risks`), Decisions (`/api/v1/recommendations`,
including accept/reject/complete actions), Trust
(`/api/v1/trust/:subjectType/:subjectId`), Incidents
(`/api/v1/incidents`, `/api/v1/incidents/:id/timeline`), and Systems
(`/api/v1/systems`) endpoints follow the same envelope, pagination, and
auth pattern. They will be documented here as they're implemented, with an
OpenAPI document generated from the Fastify schemas rather than hand
maintained separately.
