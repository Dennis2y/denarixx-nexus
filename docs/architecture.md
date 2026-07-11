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
                                                          → risk-intelligence
                                                          → decision-intelligence
                                                          → trust-intelligence
                                                          → explainability
                                                          → incident-intelligence
                                                          → audit log
                                                          → SSE stream → nexus-console
```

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
