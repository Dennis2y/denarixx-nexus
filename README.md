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

## Status: Phase 7 (Trust & Confidence Engine)

**Phase 1 (Foundation):** pnpm workspace with every package/app/edition/
integration boundary from the required structure; shared environment
validation (`@denarixx/config`), shared response/tenancy types
(`@denarixx/shared-types`), shared design tokens (`@denarixx/ui`);
`nexus-console` shell (Vite + React + Tailwind + Router + TanStack Query)
with navigation for all eight required pages (bodies are placeholders
until Phase 5 wires real data); `nexus-worker` boots under the shared env
contract; `docker-compose.yml` for local Postgres; root tooling (strict
TypeScript, ESLint, Prettier, Vitest).

**Phase 2 (Event Platform):**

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

**Phase 3 (Streaming, Correlation, Replay, Metrics):**

- `@denarixx/incident-intelligence`: deterministic correlation of events
  sharing a key (`systemId`, `entityId`, `deviceId`, `sessionId`,
  `traceId`, `requestId`, `correlationId`) within a time window, plus the
  Timeline Engine and Event Graph reads.
- `nexus-api` gained a live event bus (SSE `GET /api/v1/stream`,
  WebSocket `GET /ws/events`) via an in-process stream processor and
  broadcaster, a Replay API (`GET /api/v1/events/replay`), and real
  measured metrics (`GET /api/v1/metrics`).
- This phase was deliberately infrastructure-only: no risk scoring, no
  recommendations, no trust scoring, and no natural-language explanation.

**Phase 4 (Risk Intelligence Engine), on `feature/phase-4-risk-intelligence`:**

- Five new packages implement the first real intelligence layer -
  deterministic, rule-based, and fully explainable, with **no LLM and no
  generative AI anywhere in the stack**:
  - `@denarixx/risk-models` - Zod types/schemas for `RiskAssessment`, the
    `ConditionNode` rule DSL, scoring weights/thresholds, evidence, and
    reasoning-trace steps.
  - `@denarixx/risk-rules` - a generic interpreter for stored
    AND/OR/NOT condition trees (no rule's specific thresholds live in
    code, only this interpreter does).
  - `@denarixx/risk-scoring` - a deterministic, weighted 0-100 scoring
    formula across 9 named factors, plus independent confidence
    computation.
  - `@denarixx/risk-explanations` - template-filled (never model-called)
    summaries, recommendations, and structured reasoning traces.
  - `@denarixx/risk-engine` - orchestrates rule evaluation, scoring,
    evidence gathering, and transactional persistence against 6 new
    database tables; exposes on-demand evaluation, reads, rule CRUD, and
    safe historical replay.
- `nexus-api` gained `POST /api/v1/risk/evaluate`,
  `POST /api/v1/risk/evaluate/batch`, `GET /api/v1/risk`,
  `GET /api/v1/risk/:riskId`, `GET /api/v1/risk/:riskId/evidence`, and
  `GET /api/v1/risk/:riskId/history`.
- `nexus-worker` now runs an automatic background evaluation loop over
  every event not yet risk-evaluated (`events.riskEvaluatedAt IS NULL`),
  across every tenant, isolating per-event/per-tenant failures so one bad
  rule or event never stalls the whole queue. `scripts/replay-risk.ts`
  re-runs evaluation over already-ingested historical events.
- See `docs/api.md`, `docs/architecture.md`, and
  `docs/intelligence-pipeline.md` for the full design, and `docs/roadmap.md`
  for what's still ahead.

Packages that own later-phase logic (`decision-intelligence`,
`trust-intelligence`, `explainability`) still only export a
`PACKAGE_NAME` constant plus a passing test - deliberately, per the phased
approach. Risk Intelligence's own recommendation/confidence/reasoning
fields cover a risk-scoped slice of what those three packages will
eventually generalize; see `docs/intelligence-pipeline.md`'s Phase 4
status for the precise boundary.

**Phase 5 (Decision Intelligence Engine), on `feature/phase-5-decision-intelligence`:**

- Five new packages implement the second intelligence layer -
  deterministic, policy-driven, and fully explainable, with **no LLM and
  no generative AI anywhere in the stack**:
  - `@denarixx/decision-models` - Zod types/schemas for
    `DecisionAssessment`, `DecisionOption`, the `PolicyConditionNode`
    policy DSL, ranking weights, trade-off analysis, execution
    constraints, and simulation results.
  - `@denarixx/decision-policies` - a generic interpreter for stored
    AND/OR/NOT policy condition trees (no policy's specific thresholds
    live in code, only this interpreter does), folding
    allow/block/require_approval/adjust_priority effects into one
    outcome per candidate.
  - `@denarixx/decision-ranking` - a deterministic, weighted 0-100
    scoring formula across the spec's exact 10 ranking factors, backed
    by a fixed per-decision-type effectiveness/cost table for all 14
    built-in decision types.
  - `@denarixx/decision-simulator` - deterministic what-if projections
    reusing the same effectiveness table as ranking, so a simulation and
    a real ranked option always agree with each other.
  - `@denarixx/decision-engine` - orchestrates candidate generation,
    policy evaluation, ranking, trade-off analysis, and transactional
    persistence against 7 new database tables; exposes on-demand
    evaluation, reads, human-approval resolution, feedback recording,
    policy CRUD, and safe historical replay.
- `nexus-api` gained `POST /api/v1/decision/evaluate[/batch]`,
  `POST /api/v1/decision/simulate`, `GET /api/v1/decision`,
  `GET /api/v1/decision/:decisionId[/history|/options|/approvals]`,
  `POST /api/v1/decision/:decisionId/approvals/:approvalId/resolve`, and
  `POST /api/v1/decision/:decisionId/feedback`.
- `nexus-worker` now also runs an automatic background decision-evaluation
  loop over every risk assessment not yet decided
  (`risk_assessments.decisionEvaluatedAt IS NULL`), on its own in-flight
  guard alongside the existing risk-evaluation loop.
  `scripts/replay-decision.ts` re-runs decision evaluation over
  already-existing historical risk assessments (e.g. after a policy
  change).
- A decision that is already `approved` or `executed` is never silently
  overwritten by re-evaluation - the one deliberate persistence
  divergence from Phase 4's simpler always-update-in-place rule, since a
  decision (unlike a risk assessment) can be human-approved.
- See `docs/api.md`, `docs/architecture.md`, and
  `docs/intelligence-pipeline.md` for the full design, and `docs/roadmap.md`
  for what's still ahead.

**Phase 6 (Explainability Engine), on `feature/phase-6-explainability-engine`:**

- Five new packages implement the third intelligence layer - deterministic
  and fully evidence-backed, with **no LLM and no generative AI anywhere
  in the stack**:
  - `@denarixx/explanation-models` - Zod types/schemas for
    `ExplainabilityReport`, `ReasoningStep`/`ReasoningChain` (six trace
    types), `EvidenceLink` (seven evidence source types), `RuleMatch`,
    `PolicyMatch`, `Narrative` (five audiences), and `VisualGraph` (five
    graph types).
  - `@denarixx/evidence-engine` - turns already-existing data into
    stable, deterministically-id'd `EvidenceLink` citations, and enforces
    "no explanation may reference information that does not exist" via
    `validateEvidenceGrounding`.
  - `@denarixx/reasoning-engine` - assembles the ordered, six-type
    reasoning chain (Event → Correlation → Risk Rule → Risk Score →
    Decision Policy → Decision Ranking/Recommendation) and the rule/policy
    match records, purely by re-projecting already-computed data - never
    re-evaluating a rule or policy.
  - `@denarixx/narrative-generator` - five deterministic, template-filled
    narratives per report (executive, technical, operator, auditor,
    developer summary).
  - `@denarixx/explainability-engine` - orchestrates evidence/reasoning/
    narrative/visual-graph assembly and transactional persistence against
    7 new database tables; exposes on-demand generation, reads, and
    deterministic historical replay.
- `nexus-api` gained `POST /api/v1/explain/risk/:riskAssessmentId`,
  `POST /api/v1/explain/decision/:decisionAssessmentId`,
  `GET /api/v1/explain`, `GET /api/v1/explain/:explanationId`,
  `GET /api/v1/explain/:explanationId/reasoning`, and
  `GET /api/v1/explain/:explanationId/evidence`.
- `nexus-worker` now also runs an automatic background explanation-
  generation loop over every risk/decision assessment not yet explained
  (`{risk,decision}_assessments.explainedAt IS NULL`), on its own
  in-flight guard alongside the existing risk/decision-evaluation loops.
- See `docs/api.md`, `docs/architecture.md`, and
  `docs/intelligence-pipeline.md` for the full design, and `docs/roadmap.md`
  for what's still ahead.

The Phase 1 `explainability` stub package is left untouched; Phase 6's
real explanation logic lives in the five packages listed above, the same
precedent Phase 4/5 set for `risk-intelligence`/`decision-intelligence`.

**Phase 7 (Trust & Confidence Engine), on
`feature/phase-7-trust-confidence-engine`:**

- Six new packages implement the fourth and final intelligence layer -
  deterministic and fully evidence-backed, with **no LLM and no
  generative AI anywhere in the stack**:
  - `@denarixx/trust-models` - Zod types/schemas for `TrustAssessment`,
    a five-level trust scale (`VERY_LOW` through `VERY_HIGH`), the five
    named trust dimensions (evidence quantity, source reliability,
    agreement, freshness, conflict penalty), a five-type conflict
    taxonomy, weighted-scoring config, and a static per-evidence-
    source-type reliability baseline table.
  - `@denarixx/evidence-quality` - the "evidence quantity" dimension: a
    diminishing-returns count of the subject's own evidence citations.
  - `@denarixx/source-reliability` - the "source reliability" dimension:
    the average static baseline reliability of every distinct evidence
    source type cited.
  - `@denarixx/conflict-analysis` - the "agreement", "freshness", and
    "conflict_penalty" dimensions, plus five conflict/gap detectors
    (evidence contradictions, missing evidence, stale evidence, source
    disagreement, unresolved limitations) - all pure re-projections of
    already-computed Phase 4-6 data.
  - `@denarixx/trust-scoring` - a deterministic, weighted 0-1 scoring
    formula across the five dimensions, where the conflict-penalty
    dimension always pulls the score down rather than up, mapped to a
    five-level trust rating.
  - `@denarixx/trust-engine` - orchestrates dimension scoring and
    transactional persistence against 3 new database tables; exposes
    on-demand generation, reads, and deterministic historical replay.
    Depends entirely on `explainability-engine`'s own read functions -
    never on `risk-engine`/`decision-engine` directly.
- `nexus-api` gained `POST /api/v1/trust/risk/:riskAssessmentId`,
  `POST /api/v1/trust/decision/:decisionAssessmentId`, `GET /api/v1/trust`,
  `GET /api/v1/trust/:trustId`, `GET /api/v1/trust/:trustId/factors`, and
  `GET /api/v1/trust/:trustId/conflicts`.
- `nexus-worker` now also runs an automatic background trust-assessment-
  generation loop over every risk/decision assessment that has been
  explained but not yet trusted
  (`{risk,decision}_assessments.explainedAt IS NOT NULL AND trustedAt IS
  NULL`), on its own in-flight guard alongside the existing risk/
  decision/explain loops.
- Trust generation strictly depends on an explanation already existing
  for the subject - a stricter ordering constraint than any earlier
  stage enforces. A risk or decision assessment with no explanation yet
  returns `404` from the on-demand route and is left out of the polling
  queue entirely.
- See `docs/api.md`, `docs/architecture.md`, and
  `docs/intelligence-pipeline.md` for the full design.

The original single-package `trust-intelligence` stub (reserved in
Phase 1) is left untouched, the same deliberate-non-removal precedent
Phase 4/5/6 set for `risk-intelligence`/`decision-intelligence`/
`explainability`.

With Phase 7 complete, every intelligence-pipeline stage this repository
was scoped to build (risk analysis, decision recommendation, trust
scoring, explanation generation) now has real, implemented logic. Not yet
implemented: the Software Operations demo scenarios and real console data
wiring. See `docs/roadmap.md`.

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
pnpm risk:replay   # replay historical risk evaluation for one tenant (see below)
pnpm decision:replay # replay historical decision evaluation for one tenant (see below)
pnpm demo          # run the Software Operations demo scenarios (Phase 8+)
```

`pnpm db:seed` ensures a "Local Development" tenant exists with an active
API key matching `NEXUS_DEV_SEED_API_KEY` from `.env`, so you can
immediately do:

```bash
curl -H "Authorization: Bearer $NEXUS_DEV_SEED_API_KEY" http://localhost:4000/api/v1/events
```

`pnpm demo` still exits with a clear "not implemented yet" message - real
demo scenarios land in Phase 8.

`pnpm risk:replay -- --tenant=<slug> [--systemId=<id>] [--from=<ISO>] [--to=<ISO>]`
re-runs Risk Intelligence's deterministic evaluation over already-ingested
events for one tenant, oldest first. Safe to run repeatedly - re-evaluating
an event that already produced an assessment updates it in place rather
than duplicating it (see `docs/api.md`'s Phase 4 section).

`pnpm decision:replay -- --tenant=<slug> [--systemId=<id>] [--from=<ISO>] [--to=<ISO>]`
re-runs Decision Intelligence's deterministic evaluation over
already-existing risk assessments for one tenant, oldest first - useful
after editing decision policies or ranking weights. Also safe to run
repeatedly, and never overwrites an already-`approved`/`executed` decision
(see `docs/api.md`'s Phase 5 section).

Explainability Engine generation has no dedicated CLI replay script in
Phase 6 - `@denarixx/explainability-engine`'s `replayExplanation` is a
pure function any future script/route can call directly against a
reconstructed historical context; on-demand HTTP generation
(`POST /api/v1/explain/risk|decision/:id`) and the automatic background
worker cover every practical case today. The same is true of Trust &
Confidence Engine generation in Phase 7 -
`@denarixx/trust-engine`'s `replayTrustAssessment` is the equivalent pure
function; on-demand HTTP generation
(`POST /api/v1/trust/risk|decision/:id`) and the automatic background
worker cover every practical case.

## Demo workflow (once Phase 8 lands)

`pnpm demo` will drive all five Software Operations scenarios through the
real Event Gateway and intelligence pipeline, so what you see in the
console - risks, recommendations, trust scores, incidents - is produced by
the same code path real integrations use, not hardcoded fixture data.

## Limitations

- Deterministic, rule-based risk analysis (Phase 4), deterministic,
  policy-driven decision generation (Phase 5), deterministic,
  evidence-backed explanation generation (Phase 6), and deterministic,
  evidence-backed trust scoring (Phase 7) only - no machine-learning model
  or LLM exists anywhere in this version, and none is claimed.
- Decision generation is per-risk-assessment, not yet a cross-risk,
  portfolio-level prioritization view - see `docs/intelligence-pipeline.md`'s
  "Phase 5 status".
- Explanation generation is per-risk-assessment or per-decision-assessment,
  not yet a portfolio-level or cross-subject aggregate explanation - see
  `docs/intelligence-pipeline.md`'s "Phase 6 status".
- Trust generation strictly depends on an explanation already existing for
  the subject, and uses the same default weight/threshold configuration
  for every tenant (no persisted per-tenant overrides yet) - see
  `docs/intelligence-pipeline.md`'s "Phase 7 status".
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
