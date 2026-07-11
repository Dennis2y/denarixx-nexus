# Architecture

Denarixx NEXUS is a modular monolith: one deployable API process, one
deployable console, one deployable worker process, and a set of internal
packages with enforced boundaries between them. There is no microservice
mesh, no Kafka, no Redis, no Kubernetes in this phase - the goal is a system
a small team can run, debug, and reason about end to end.

## Applications (`apps/`)

- **nexus-api** - Fastify HTTP API. Owns the Event Gateway, all REST
  endpoints, and (from Phase 2 onward) the SSE stream. Stateless: all
  durable state lives in Postgres via `@denarixx/database`.
- **nexus-console** - Vite + React single-page app. Talks to nexus-api only
  through its public HTTP/SSE contract, never imports backend packages
  directly except for pure types/tokens (`@denarixx/shared-types`,
  `@denarixx/ui`).
- **nexus-worker** - background process for work that shouldn't block a
  request/response cycle: incident re-correlation sweeps, scheduled
  statistical anomaly checks. Shares intelligence packages with nexus-api;
  never talks to the console directly.

## Packages (`packages/`)

Each package is a single-purpose library with one reason to change:

- **event-schema** - the Zod contract every producer (integrations, editions,
  future Denarixx products) and consumer (API, worker) agrees on. This is
  the seam the whole platform is built around.
- **database** - Drizzle ORM schema, migrations, and typed query
  functions. The only package allowed to know SQL/Drizzle exists.
- **operational-memory** - the durable read/write API over `database` that
  answers "what happened, when, with what evidence, what was recommended,
  how confident, what happened after." Intelligence packages read/write
  through this, never through `database` directly.
- **risk-intelligence**, **decision-intelligence**, **trust-intelligence**,
  **explainability**, **incident-intelligence** - the five stages of the
  intelligence pipeline (see `intelligence-pipeline.md`). Each takes
  structured input and returns structured output; none formats HTML or HTTP
  responses.
- **shared-types** - cross-cutting types with no business logic
  (`ApiSuccess`/`ApiError`, pagination, `TenantContext`). The single place
  these are defined so no two packages redeclare the same shape.
- **config** - environment loading/validation (Zod-backed `loadEnv`). Every
  app boots through this instead of reading `process.env` directly.
- **ui** - shared design tokens and (later) presentational React
  components used only by nexus-console.

## Editions (`editions/`)

An edition is a bundle of demo data, scenario generators, and
edition-specific event types built *on top of* the core packages - it must
never fork or duplicate core intelligence logic. `software-operations` is
the only edition implemented in this phase; it exists to prove the core
platform is genuinely reusable, not to become a second product.

## Integrations (`integrations/`)

Adapters that turn a third-party signal (a GitHub webhook, a generic HTTP
webhook, a simulated telemetry generator) into a `NexusEvent` and post it to
the Event Gateway. Integrations only ever produce events through the public
API contract - they have no privileged internal access.

## Data flow boundary

```
integrations/editions  →  nexus-api (Event Gateway)  →  operational-memory
                                                          → stream processor (async, non-blocking)
                                                             → incident-intelligence (correlation)
                                                             → event broadcaster → SSE / WebSocket → nexus-console
                                                          → risk-intelligence        [Phase 4+]
                                                          → decision-intelligence    [Phase 4+]
                                                          → trust-intelligence       [Phase 4+]
                                                          → explainability           [Phase 4+]
                                                          → audit log
```

Ingestion (validate, persist, audit-log) is synchronous and is the point of
no return - an event is queryable as soon as `POST /api/v1/events` returns,
regardless of what happens downstream. Everything from the stream
processor onward is asynchronous, best-effort, and decoupled: a
correlation failure or a slow/overwhelmed stream subscriber never blocks
or fails ingestion (see `intelligence-pipeline.md` and
`apps/nexus-api/src/lib/streamProcessor.ts`).

## Deviations from the requested structure

None yet. The tree under `denarixx-nexus/` matches the requested structure
exactly. If a later phase requires a deviation, it will be documented here
with the reason at the time it happens.

## Phase 1 status

Every package/app above exists as a real, independently typechecked and
buildable unit with its declared dependencies wired through pnpm workspace
protocol. Packages that own later-phase logic (`event-schema`, `database`,
`operational-memory`, and the five intelligence packages) currently export
only a `PACKAGE_NAME` constant plus a passing test - this proves the
workspace boundary and build/test pipeline before any business logic is
written on top of it.

## Phase 3 status: streaming and correlation infrastructure

Phase 3 added a live event bus and a deterministic correlation engine -
explicitly *infrastructure only*: no risk scoring, no recommendations, no
trust scoring, no natural-language explanation, and no LLM involvement
anywhere in this phase. See `intelligence-pipeline.md` for exactly which
pipeline stages this does and does not cover.

- **`incident-intelligence`** now implements real correlation: events
  sharing at least one key (`systemId`, `entityId`, `deviceId`,
  `sessionId`, `traceId`, `requestId`, `correlationId`) within a time
  window are grouped lazily (a solo event never gets its own group), with
  deterministic merging when a new event bridges two previously separate
  groups. It also composes the Timeline Engine and the Event Graph
  (event → evidence → related events → correlation group → timeline
  window) as pure reads over what ingestion and correlation already
  persisted.
- **`nexus-api`** gained an in-process stream processor
  (`lib/streamProcessor.ts`) that decouples correlation + live-bus publish
  from the ingestion request/response cycle, an event broadcaster
  (`lib/eventBroadcaster.ts`) backing both SSE (`GET /api/v1/stream`) and
  WebSocket (`GET /ws/events`), a Replay API over the durable event store,
  and a metrics endpoint (`GET /api/v1/metrics`) reporting real, measured
  counters/gauges (see `api.md`).

### Scaling limitation: single-instance, in-process

The stream processor, event broadcaster, and metrics collector all live in
one Node process's memory - there is no Kafka/Redis/other shared broker
behind them (deliberately, per the "modular monolith" principle at the top
of this document). This means:

- Running multiple `nexus-api` replicas gives each one an independent
  queue, subscriber set, and metrics snapshot - a client connected to
  replica A will never see a live event that was ingested via replica B.
  A future phase that needs horizontal scaling of the live bus would need
  to introduce a shared pub/sub layer (e.g. Postgres `LISTEN`/`NOTIFY` for
  a first step, or a real broker for higher throughput) behind the same
  `EventBroadcaster` interface, so routes would not need to change.
- Correlation itself is per-process and per-transaction-safe, but not
  cross-process-safe: concurrent correlation of overlapping events across
  two replicas has the same race documented in `api.md`'s Phase 3 known
  limitations, just multiplied across processes instead of just across
  in-process workers.
- None of this affects ingestion's durability or correctness guarantees -
  only the live-bus and correlation-freshness guarantees are
  process-local.
