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

## Implemented in Phase 4 (Risk Intelligence)

Everything below shares the same envelope/pagination/auth conventions as
Phases 2-3. All routes require `Authorization: Bearer <api-key>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/risk/evaluate` | Evaluates every enabled rule against one event's full context (correlation group, system criticality) and persists an assessment per matched rule. |
| `POST` | `/api/v1/risk/evaluate/batch` | Same, for up to 100 event ids in one call. |
| `GET` | `/api/v1/risk` | Lists this tenant's risk assessments. Filters: `riskLevel`, `riskType`, `status`, `systemId`, `entityId`. Paginated (`page`, `pageSize`). |
| `GET` | `/api/v1/risk/:riskId` | Retrieves one risk assessment in full (all `RiskAssessment` fields). |
| `GET` | `/api/v1/risk/:riskId/evidence` | The assessment's full, append-only evidence list. |
| `GET` | `/api/v1/risk/:riskId/history` | The assessment's full, append-only score/level/status history. |

Risk evaluation is **not** triggered automatically by `POST /api/v1/events`
- it happens either via `nexus-worker`'s background poll loop (the normal,
automatic path for newly-ingested events), via the on-demand routes above,
or via `scripts/replay-risk.ts` for historical backfill. See
`architecture.md`'s "Phase 4 status" for why, and its sequence diagrams
for exactly how each path reaches the same `risk-engine` code.

### `POST /api/v1/risk/evaluate`

```bash
curl -X POST http://localhost:4000/api/v1/risk/evaluate \
  -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "eventId": "3fa85f64-5717-4562-b3fc-2c963f66afa6" }'
```

Response is `ApiSuccess<RiskAssessment[]>` - zero or more assessments,
depending on how many rules matched. Every assessment includes:

```json
{
  "riskId": "...",
  "tenantId": "...",
  "systemId": "reactor-control",
  "entityId": null,
  "createdAt": "2026-07-12T09:00:00.000Z",
  "updatedAt": "2026-07-12T09:00:00.000Z",
  "riskType": "single-critical-severity-event",
  "category": "Safety",
  "riskLevel": "MEDIUM",
  "riskScore": 42,
  "confidence": 0.6,
  "status": "active",
  "summary": "Safety risk \"Single critical-severity event\" matched for reactor-control: 1 condition matched, scored MEDIUM (42/100, confidence 0.60) from 1 piece of evidence.",
  "recommendation": "Review within the next business day and confirm no further action is required.",
  "supportingEvidence": [ "..." ],
  "contributingEvents": [ "3fa85f64-5717-4562-b3fc-2c963f66afa6" ],
  "reasoningTrace": [ "..." ],
  "affectedAssets": [],
  "affectedSystems": ["reactor-control"],
  "affectedEntities": [],
  "nextEvaluationTime": "2026-07-12T09:01:00.000Z"
}
```

Malformed body (`eventId` missing or not a UUID) -> `400 VALIDATION_ERROR`.
An `eventId` that doesn't exist (or belongs to another tenant) evaluates to
zero assessments (`200`, `data: []`), not a `404` - "nothing matched" and
"nothing to evaluate" are the same outcome from the caller's point of view.

### `POST /api/v1/risk/evaluate/batch`

Same shape, body is `{ "eventIds": ["...", "..."] }` (1-100 ids). Each
event is evaluated independently and in array order; multiple events can
converge on the same underlying assessment (same `systemId`/`entityId`/
`riskType`) - the upsert-by-pattern persistence model (see
`architecture.md`) makes that safe and correct regardless of order or
repetition.

### `GET /api/v1/risk`

```bash
curl -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  "http://localhost:4000/api/v1/risk?riskLevel=HIGH&status=active&page=1&pageSize=20"
```

Response is `ApiSuccess<RiskAssessment[]>` with
`meta.pagination = { page, pageSize, totalItems, totalPages }`.

### `GET /api/v1/risk/:riskId`, `/evidence`, `/history`

`:riskId` is the assessment's own id (not an event id). All three return
`404 NOT_FOUND` if the assessment doesn't exist *or* belongs to a
different tenant - the two cases are intentionally indistinguishable to
the caller, matching the existing convention from `GET /api/v1/events/:eventId`.

`/evidence` returns `ApiSuccess<RiskEvidenceItem[]>` (append-only - every
evaluation pass that touched this assessment added to this list, nothing
is ever removed). `/history` returns `ApiSuccess<RiskHistoryEntry[]>` (one
entry per evaluation pass that touched this assessment, recording the
before/after score, level, and status).

## Known limitations (Phase 4)

- Per-tenant scoring configuration (`RiskTenantConfig` - weights, level
  thresholds, criticality multipliers, alert threshold) exists as a typed
  shape in `@denarixx/risk-models` with sensible defaults, and per-rule
  `weightOverrides` are respected, but there is no dedicated HTTP endpoint
  yet to read/write a tenant's whole config, or to manage `risk_rules`
  themselves over the API (rule creation/seeding is currently
  code/script-level only, via `risk-engine`'s `createRule`/
  `seedDefaultRules`). See "Recommended Phase 5 work" in the Phase 4
  completion report.
- `risk_annotations` and `risk_feedback` have full database tables and
  package-level support (`risk-engine` doesn't yet expose reads/writes for
  either) but no HTTP routes yet - operator annotations and structured
  confirm/false-positive/needs-review feedback are modeled but not
  reachable over the API in this phase.
- The background worker (`nexus-worker`) is a single-instance polling
  loop, matching Phase 3's stream processor's single-instance model (see
  its "Scaling limitation") - running multiple worker replicas would have
  each one polling the same queue independently; nothing currently
  coordinates them to avoid redundant (harmless, but wasteful) evaluation
  of the same event by more than one replica.
- `systems.criticality` can only be changed via a direct database update
  today (see `architecture.md`'s Phase 4 database schema section) - there
  is no `PATCH /api/v1/systems/:systemId` yet.

## Implemented in Phase 5 (Decision Intelligence)

Everything below shares the same envelope/pagination/auth conventions as
Phases 2-4. All routes require `Authorization: Bearer <api-key>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/decision/evaluate` | Generates (or refreshes) a decision for one risk assessment: candidate generation, policy evaluation, ranking, trade-off analysis, persistence. |
| `POST` | `/api/v1/decision/evaluate/batch` | Same, for up to 100 risk assessment ids in one call. |
| `POST` | `/api/v1/decision/simulate` | Deterministic what-if simulation: given a `riskAssessmentId` and a `decisionType`, projects the outcome without persisting a decision. |
| `GET` | `/api/v1/decision` | Lists this tenant's decisions. Filters: `decisionStatus`, `decisionType`, `priority`, `systemId`, `entityId`, `riskAssessmentId`. Paginated (`page`, `pageSize`). |
| `GET` | `/api/v1/decision/:decisionId` | Retrieves one decision in full (all `DecisionAssessment` fields). |
| `GET` | `/api/v1/decision/:decisionId/history` | The decision's full, append-only status/type/score history. |
| `GET` | `/api/v1/decision/:decisionId/options` | Every candidate option considered (>= 2, per the spec's "never only one option" rule), ranked. |
| `GET` | `/api/v1/decision/:decisionId/approvals` | The decision's required-approval slots and their current status. |
| `POST` | `/api/v1/decision/:decisionId/approvals/:approvalId/resolve` | Approve or reject one required-approval slot. `409 CONFLICT` if already resolved. |
| `POST` | `/api/v1/decision/:decisionId/feedback` | Records operator feedback (`effective`/`ineffective`/`partially_effective`/`needs_review`) on a decision's outcome. |

The last four routes (approvals list/resolve, feedback) are beyond the 6
routes the Phase 5 spec's own API section explicitly lists (evaluate,
simulate, list, get-by-id, history, options) - without them, the spec's
own Human Approval Workflow and decision-history feedback-loop
requirements would have no way to be exercised end to end over HTTP. See
`architecture.md`'s "Phase 5 status" for the full design and
`decision.ts`'s own doc comment for this rationale in the code itself.

Decision evaluation is **not** triggered automatically by
`POST /api/v1/risk/evaluate` - it happens either via `nexus-worker`'s
background poll loop (the normal, automatic path for newly-produced risk
assessments), via the on-demand routes above, or via
`scripts/replay-decision.ts` for historical backfill after a policy
change. See `architecture.md`'s "Phase 5 status" for why, and its
sequence diagrams for exactly how each path reaches the same
`decision-engine` code.

### `POST /api/v1/decision/evaluate`

```bash
curl -X POST http://localhost:4000/api/v1/decision/evaluate \
  -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "riskAssessmentId": "3fa85f64-5717-4562-b3fc-2c963f66afa6" }'
```

Response is `ApiSuccess<DecisionAssessment>`:

```json
{
  "decisionId": "...",
  "tenantId": "...",
  "systemId": "reactor-control",
  "entityId": null,
  "riskAssessmentId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "decisionType": "Restart",
  "decisionStatus": "proposed",
  "decisionScore": 78,
  "confidence": 0.68,
  "priority": "HIGH",
  "recommendedAction": { "decisionType": "Restart", "rank": 1, "isRecommended": true, "...": "..." },
  "alternativeActions": [ "..." ],
  "reasoningTrace": [ "..." ],
  "supportingEvidence": [ "..." ],
  "tradeOffAnalysis": [ "..." ],
  "estimatedImpact": "Restart: approximately 60% estimated risk reduction, with an estimated 5 minute(s) of downtime.",
  "estimatedCost": 0.25,
  "estimatedBenefit": 0.7,
  "estimatedRiskReduction": 0.6,
  "requiredApprovals": [],
  "rollbackStrategy": "If the restart does not resolve the issue, restore the service from its last known-good state and re-open the decision.",
  "executionConstraints": { "requiresMaintenanceWindow": false, "prerequisiteActions": [], "estimatedDurationMinutes": 5, "notes": "" },
  "createdAt": "2026-07-12T09:00:00.000Z",
  "updatedAt": "2026-07-12T09:00:00.000Z"
}
```

A `riskAssessmentId` that doesn't exist (or belongs to another tenant)
returns `404 NOT_FOUND` - unlike risk's own `/evaluate` (where "nothing
matched" and "nothing to evaluate" are the same 200-with-empty-array
outcome), a decision always requires a real risk assessment to consume,
so a missing one is a genuine not-found condition.

### `POST /api/v1/decision/simulate`

```bash
curl -X POST http://localhost:4000/api/v1/decision/simulate \
  -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "riskAssessmentId": "3fa85f64-5717-4562-b3fc-2c963f66afa6", "decisionType": "Shutdown" }'
```

Response is `ApiSuccess<DecisionSimulationResult>` - a persisted,
deterministic what-if projection (`expectedOutcome`,
`estimatedRiskReduction`, `estimatedOperationalImpact`, `assumptions[]`),
never a live decision. Optionally pass `decisionId` to associate the
simulation with an already-existing decision (e.g. "what if we had picked
the alternative instead").

### `GET /api/v1/decision/:decisionId/approvals` and `.../resolve`

```bash
curl -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  http://localhost:4000/api/v1/decision/$DECISION_ID/approvals

curl -X POST http://localhost:4000/api/v1/decision/$DECISION_ID/approvals/$APPROVAL_ID/resolve \
  -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "status": "approved", "comment": "Confirmed with on-call operator" }'
```

Any single rejection immediately rejects the whole decision; the decision
only moves to `approved` once every required approval slot has been
approved (see `architecture.md`). Resolving an already-resolved approval
returns `409 CONFLICT`.

## Known limitations (Phase 5)

- `risk_assessments.decisionEvaluatedAt` is only cleared to `NULL` (and
  therefore re-queued by `nexus-worker`) on a risk assessment's *first*
  evaluation - a later re-evaluation of an already-decided risk assessment
  (new correlated evidence, a status change, etc.) is not automatically
  re-queued for a fresh decision in Phase 5. `POST /api/v1/decision/evaluate`
  and `scripts/replay-decision.ts` both still work correctly on demand for
  this case; only the fully-automatic path has this gap.
- No dedicated `maintenance_windows` table or endpoint exists (the Phase 5
  spec's own table list omits one) - `decision-policies`' maintenance-
  window condition is fully implemented and tested, but `decision-engine`
  always evaluates it against an empty window list today. See
  `architecture.md`'s "Deviations" section.
- Decision policy CRUD (`decision-engine`'s `listAllPolicies`/
  `createPolicy`/`seedDefaultPolicies`) has full package-level support but
  no HTTP routes yet - managing `decision_policies` over the API, the same
  gap Phase 4 documented for `risk_rules`, remains code/script-level only.
- `decision_options` is replaced wholesale on every fresh evaluation
  (reflects only the latest evaluation, not a full options history) -
  `decision_history` is the append-only audit trail for status/type/score
  changes over time, but a prior evaluation's *full* candidate set is not
  separately preserved once superseded.
- The background worker's two polling loops (risk, decision) share the
  same single-instance limitation Phase 3/4 already documented - see
  "Known limitations (Phase 4)" above.

## Implemented in Phase 6 (Explainability)

Everything below shares the same envelope/pagination/auth conventions as
Phases 2-5. All routes require `Authorization: Bearer <api-key>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/explain/risk/:riskAssessmentId` | Generates (or refreshes) the full `ExplainabilityReport` for one risk assessment: evidence, reasoning chain, rule matches, five narratives, five visual graphs. |
| `POST` | `/api/v1/explain/decision/:decisionAssessmentId` | Same, for one decision assessment - the reasoning chain covers both the decision and the risk assessment it reviewed. |
| `GET` | `/api/v1/explain` | Lists this tenant's explanations. Filters: `subjectType` (`risk_assessment`/`decision_assessment`), `systemId`, `entityId`. Paginated (`page`, `pageSize`). |
| `GET` | `/api/v1/explain/:explanationId` | Retrieves one explanation in full (all `ExplainabilityReport` fields, including all five narratives and all five visual graphs inline). |
| `GET` | `/api/v1/explain/:explanationId/reasoning` | The explanation's ordered reasoning chain as real rows, with each step's `evidenceIds` reconstructed from `evidence_links`. |
| `GET` | `/api/v1/explain/:explanationId/evidence` | Every evidence citation the explanation makes, as real rows. |

A report's `ruleMatches`/`policyMatches`/narratives/visual graphs are
already inline on the full `GET /:explanationId` response, so they don't
get their own routes beyond that - the same "route surface matches actual
need, not one route per field" precedent `decision.ts` established in
Phase 5. See `architecture.md`'s "Phase 6 status" for the full design and
`explain.ts`'s own doc comment for this rationale in the code itself.

Explanation generation is **not** triggered automatically by
`POST /api/v1/risk/evaluate` or `POST /api/v1/decision/evaluate` - it
happens either via `nexus-worker`'s background poll loop (the normal,
automatic path for newly-produced risk/decision assessments) or via the
on-demand routes above. See `architecture.md`'s "Phase 6 status" for why,
and its sequence diagrams for exactly how each path reaches the same
`explainability-engine` code.

### `POST /api/v1/explain/risk/:riskAssessmentId`

```bash
curl -X POST http://localhost:4000/api/v1/explain/risk/3fa85f64-5717-4562-b3fc-2c963f66afa6   -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY"
```

Response is `ApiSuccess<ExplainabilityReport>`:

```json
{
  "explanationId": "...",
  "tenantId": "...",
  "subjectType": "risk_assessment",
  "riskAssessmentId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "decisionAssessmentId": null,
  "systemId": "reactor-control",
  "entityId": null,
  "generatedAt": "2026-07-12T09:00:00.000Z",
  "updatedAt": "2026-07-12T09:00:00.000Z",
  "summary": "Explains risk assessment ... (HIGH, score 82) via 4 reasoning step(s) and 3 evidence citation(s).",
  "reasoningChain": [ "..." ],
  "evidenceLinks": [ "..." ],
  "ruleMatches": [ { "ruleId": "...", "ruleName": "High severity", "matched": true, "conditionSummary": "1 of 1 condition(s) matched", "...": "..." } ],
  "policyMatches": [],
  "narrativeExecutive": "HIGH risk (82/100) detected on reactor-control: ... No decision has been generated for this risk yet. Overall explanation confidence: 90%.",
  "narrativeTechnical": "...",
  "narrativeOperator": "...",
  "narrativeAuditor": "...",
  "narrativeDeveloperSummary": "riskId=... decisionId=null generatorVersion=1.0.0 reasoningSteps=4 (rule=1, risk=1, ...) ...",
  "visualGraphs": [ { "graphType": "decision_tree", "nodes": [ "..." ], "edges": [ "..." ] }, "... four more" ],
  "confidence": 0.9,
  "evidenceCompleteness": 1,
  "contributingFactors": [ "severity (contribution 0.412)", "..." ],
  "limitations": [],
  "generatorVersion": "1.0.0"
}
```

A `riskAssessmentId` that doesn't exist (or belongs to another tenant)
returns `404 NOT_FOUND` - the same convention decision's own `/evaluate`
route uses.

### `GET /api/v1/explain/:explanationId/reasoning`

```bash
curl -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY"   http://localhost:4000/api/v1/explain/$EXPLANATION_ID/reasoning
```

Response is `ApiSuccess<ReasoningStep[]>` - the ordered chain, each step
tagged with one of the six trace types (`rule`, `risk`, `policy`,
`decision`, `timeline`, `correlation`) and its own `evidenceIds`.

## Known limitations (Phase 6)

- `risk_assessments.explainedAt`/`decision_assessments.explainedAt` are
  only cleared to `NULL` (and therefore re-queued by `nexus-worker`) on an
  assessment's *first* evaluation - the same carried-over staleness
  caveat Phase 5 documents for `decisionEvaluatedAt`. The on-demand routes
  above always produce a fresh report regardless.
- Policy-to-approval attribution on `PolicyMatch.requiredApprovalRoles` is
  aggregate, not per-policy, when more than one `require_approval` policy
  matched the same decision - see `architecture.md`'s "Known limitations
  (Phase 6)" for the full reasoning; surfaced as a `limitations` entry on
  the affected report itself.
- The background worker's four polling loops (risk, decision, explain,
  trust) share the same single-instance limitation Phase 3/4 already
  documented - see "Known limitations (Phase 4)" above.

## Implemented in Phase 7 (Trust & Confidence)

Everything below shares the same envelope/pagination/auth conventions as
Phases 2-6. All routes require `Authorization: Bearer <api-key>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/trust/risk/:riskAssessmentId` | Generates (or refreshes) the full `TrustAssessment` for one risk assessment: five weighted dimensions, detected conflicts/gaps, overall score and level. Returns `404` if the risk assessment has no explanation yet. |
| `POST` | `/api/v1/trust/decision/:decisionAssessmentId` | Same, for one decision assessment. Returns `404` if the decision assessment has no explanation yet. |
| `GET` | `/api/v1/trust` | Lists this tenant's trust assessments. Filters: `subjectType` (`risk_assessment`/`decision_assessment`), `systemId`, `entityId`. Paginated (`page`, `pageSize`). |
| `GET` | `/api/v1/trust/:trustId` | Retrieves one trust assessment in full (all `TrustAssessment` fields, including all five factors and every detected conflict inline). |
| `GET` | `/api/v1/trust/:trustId/factors` | The assessment's five trust-dimension factors as real rows. |
| `GET` | `/api/v1/trust/:trustId/conflicts` | Every conflict/gap the assessment detected, as real rows. |

A trust assessment's `factors`/`conflicts` are already inline on the full
`GET /:trustId` response, so they don't get their own routes beyond
that - the same "route surface matches actual need, not one route per
field" precedent `explain.ts` established in Phase 6. See
`architecture.md`'s "Phase 7 status" for the full design.

Trust generation is **not** triggered automatically by
`POST /api/v1/explain/risk|decision/:id` - it happens either via
`nexus-worker`'s background poll loop (the normal, automatic path for
newly-explained risk/decision assessments) or via the on-demand routes
above. Unlike every earlier stage, trust generation also requires an
explanation to already exist for the subject - see `architecture.md`'s
"Phase 7 status" for why.

### `POST /api/v1/trust/risk/:riskAssessmentId`

```bash
curl -X POST http://localhost:4000/api/v1/trust/risk/3fa85f64-5717-4562-b3fc-2c963f66afa6   -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY"
```

Response is `ApiSuccess<TrustAssessment>`:

```json
{
  "trustId": "...",
  "tenantId": "...",
  "subjectType": "risk_assessment",
  "riskAssessmentId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "decisionAssessmentId": null,
  "systemId": "reactor-control",
  "entityId": null,
  "generatedAt": "2026-07-12T09:00:00.000Z",
  "updatedAt": "2026-07-12T09:00:00.000Z",
  "trustScore": 0.78,
  "trustLevel": "HIGH",
  "factors": [
    { "dimension": "evidence_quantity", "rawValue": 3, "normalized": 0.6, "weight": 0.2, "contribution": 0.12, "rationale": "3 evidence link(s) cited (full quantity credit at 5)." },
    "... four more, one per dimension"
  ],
  "conflicts": [],
  "evidenceQuantity": 3,
  "evidenceQualityScore": 1,
  "sourceReliabilityScore": 0.88,
  "agreementScore": 1,
  "freshnessScore": 0.95,
  "conflictPenalty": 0,
  "summary": "Trust assessment for risk assessment ...: HIGH trust (78%), based on 3 evidence link(s) and 0 conflict/gap(s) detected.",
  "limitations": [],
  "generatorVersion": "1.0.0"
}
```

A `riskAssessmentId` that doesn't exist, or that exists but has no
explanation yet, returns `404 NOT_FOUND` - the same convention every
earlier phase's generation route uses for an unknown subject.

### `GET /api/v1/trust/:trustId/conflicts`

```bash
curl -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY"   http://localhost:4000/api/v1/trust/$TRUST_ID/conflicts
```

Response is `ApiSuccess<TrustConflict[]>` - every conflict/gap detected,
each tagged with one of the five conflict types
(`evidence_contradiction`, `missing_evidence`, `stale_evidence`,
`source_disagreement`, `unresolved_limitation`) and a severity
(`minor`/`moderate`/`major`).

## Known limitations (Phase 7)

- `risk_assessments.trustedAt`/`decision_assessments.trustedAt` are only
  cleared to `NULL` (and therefore re-queued by `nexus-worker`) on an
  assessment's *first* explanation - the same carried-over staleness
  caveat Phase 5/6 document for `decisionEvaluatedAt`/`explainedAt`. The
  on-demand routes above always produce a fresh assessment regardless.
- Trust generation strictly depends on an explanation already existing
  for the subject - a stricter ordering constraint than any earlier
  stage enforces. See `architecture.md`'s "Known limitations (Phase 7)"
  for the full reasoning.
- No per-tenant trust weight/threshold overrides yet - every tenant uses
  the same default configuration, the same state `risk-engine`'s own
  scoring weights are still in.

## Planned for later phases

Incidents (`/api/v1/incidents`) and Systems (`/api/v1/systems`)
endpoints follow the same envelope, pagination, and auth pattern. They
will be documented here as they're implemented, with an OpenAPI document
generated from the Fastify schemas rather than hand maintained
separately.
