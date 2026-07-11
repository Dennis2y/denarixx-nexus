# Denarixx NEXUS™

Denarixx NEXUS is a reusable AI Safety and Operational Intelligence
platform. It receives operational events from software systems, machines,
vehicles, aircraft, assistive devices, logistics systems, and future
Denarixx products; stores and analyzes them; detects risk; recommends
concrete actions; explains its reasoning; reconstructs incidents; and shows
the evidence behind every conclusion.

**This version is a decision-support and demonstration platform. It is not
an autonomous controller, and it is not certified or represented as
suitable for aviation, medical, automotive, or other safety-critical
production use.**

## What this first version includes

- The reusable NEXUS core: event contract, database layer, operational
  memory, risk intelligence, decision intelligence, trust intelligence,
  explainability, and incident intelligence.
- One demonstration edition, **Software Operations**, proving the core is
  genuinely reusable rather than built around a single use case.
- A console (React), an API (Fastify), and a worker (Node), all in
  TypeScript, in one pnpm-workspace monorepo.

See `docs/roadmap.md` for the full phase plan and future integration paths
(Aura & Terra, AERIS, Vision AI, Africa AI, and future industry editions).

## Status: Phase 2 (Event Platform)

**Phase 1 (Foundation):** pnpm workspace with every package/app/edition/
integration boundary from the required structure; shared environment
validation (`@denarixx/config`), shared response/tenancy types
(`@denarixx/shared-types`), shared design tokens (`@denarixx/ui`);
`nexus-console` shell (Vite + React + Tailwind + Router + TanStack Query)
with navigation for all eight required pages (bodies are placeholders
until Phase 5 wires real data); `nexus-worker` boots under the shared env
contract; `docker-compose.yml` for local Postgres; root tooling (strict
TypeScript, ESLint, Prettier, Vitest).

**Phase 2 (Event Platform), on `feature/phase-2-event-platform`:**

- `@denarixx/event-schema`: strict Zod `NexusEvent`/`NexusEvidence`
  schemas, with a separate input schema (no client-supplied `receivedAt`).
- `@denarixx/database`: Drizzle schema for all 7 Phase 2 tables (tenants,
  systems, api_keys, events, evidence, validation_failures, audit_logs),
  generated SQL migrations, indexes on every filterable column.
- `@denarixx/operational-memory`: transactional event/evidence ingestion,
  idempotent on `(tenantId, eventId)`, tenant isolation on every query,
  API-key hashing/resolution, validation-failure recording, audit logging.
- `nexus-api` Event Gateway: `POST /api/v1/events`,
  `POST /api/v1/events/batch`, `GET /api/v1/events`,
  `GET /api/v1/events/:eventId`, all behind development API-key auth.
  `/ready` now runs a real database check.
- Tests run against **PGlite** (a real Postgres engine compiled to WASM)
  applying the exact same migrations as production - see
  `docs/architecture.md` for why, and `docker-compose.yml` +
  `pnpm db:migrate` for verifying against real Postgres.

Packages that own later-phase logic (`risk-intelligence`,
`decision-intelligence`, `trust-intelligence`, `explainability`,
`incident-intelligence`) still only export a `PACKAGE_NAME` constant plus
a passing test - deliberately, per the phased approach.

Not yet implemented: all intelligence modules, incident correlation, live
SSE streaming, the Software Operations demo scenarios, and real console
data wiring. See `docs/roadmap.md`.

## Architecture

See `docs/architecture.md` for package boundaries and `docs/event-model.md`
/ `docs/intelligence-pipeline.md` for the event contract and processing
pipeline.

## Requirements

- Node.js >= 20 (developed against Node 22)
- pnpm (this repo pins `packageManager: pnpm@11.11.0`; run
  `corepack enable && corepack prepare pnpm@11.11.0 --activate` if you don't
  have it)
- Docker (for local Postgres) - or a Postgres 16 instance you point
  `DATABASE_URL` at directly

## Setup

```bash
cp .env.example .env
pnpm install
docker compose up -d          # starts local Postgres on :5432
pnpm dev                      # starts nexus-api (:4000) and nexus-console (:5173)
```

Verify the API is up:

```bash
curl http://localhost:4000/health
curl http://localhost:4000/ready
```

## Commands

```bash
pnpm install       # install all workspace dependencies
pnpm dev           # run nexus-api + nexus-console in dev mode
pnpm build         # build every app/package
pnpm test          # run all Vitest suites
pnpm lint          # ESLint across the whole workspace
pnpm typecheck     # tsc --noEmit across the whole workspace
pnpm db:generate   # generate Drizzle migrations from the schema
pnpm db:migrate    # apply migrations to DATABASE_URL
pnpm db:seed       # idempotently seed a dev tenant + API key (see below)
pnpm demo          # run the Software Operations demo scenarios (Phase 6+)
```

`pnpm db:seed` ensures a "Local Development" tenant exists with an active
API key matching `NEXUS_DEV_SEED_API_KEY` from `.env`, so you can
immediately do:

```bash
curl -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" http://localhost:4000/api/v1/events
```

`pnpm demo` still exits with a clear "not implemented yet" message - real
demo scenarios land in Phase 6.

## Demo workflow (once Phase 6 lands)

`pnpm demo` will drive all five Software Operations scenarios through the
real Event Gateway and intelligence pipeline, so what you see in the
console - risks, recommendations, trust scores, incidents - is produced by
the same code path real integrations use, not hardcoded fixture data.

## Limitations

- Deterministic, rule-based risk analysis only - no machine-learning model
  exists in this version, and none is claimed.
- Development API-key auth only - real authentication (OAuth/OIDC, per-key
  scoping, rotation) is a future phase; the mechanism is abstracted so it
  can be swapped without touching route handlers.
- One demonstration edition (Software Operations) - the platform is
  designed to be reusable across future editions, but only one is built
  here.
- No regulatory compliance claims of any kind.

## Troubleshooting

- **`pnpm: command not found`** - enable Corepack: `corepack enable`, then
  `corepack prepare pnpm@11.11.0 --activate`.
- **API fails to boot with an environment error** - check `.env` against
  `.env.example`; `@denarixx/config` validates and lists every missing/
  invalid field at once.
- **`docker compose up` fails** - ensure Docker Desktop (or your Docker
  daemon) is running; NEXUS itself does not require Docker except for local
  Postgres.
- **Port already in use (4000 or 5173)** - override `NEXUS_API_PORT` in
  `.env`, or stop whatever else is bound to that port.
