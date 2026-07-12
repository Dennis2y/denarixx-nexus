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
- **risk-models**, **risk-rules**, **risk-scoring**, **risk-explanations**,
  **risk-engine** - the Risk Intelligence stage of the pipeline (Phase 4;
  see `intelligence-pipeline.md` and this document's Phase 4 status
  below), split into five single-purpose packages rather than one
  monolithic `risk-intelligence` package (a deliberate deviation from the
  originally sketched five-package intelligence layer - see "Deviations"
  below).
- **decision-intelligence**, **trust-intelligence**, **explainability** -
  still-unimplemented stages of the intelligence pipeline (see
  `intelligence-pipeline.md`). Each will take structured input and return
  structured output; none will format HTML or HTTP responses.
- **incident-intelligence** - correlation, timeline, and event-graph
  reads (Phase 3).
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
                                                          → audit log
                                                          → events.riskEvaluatedAt = NULL (queued)
                                                             → nexus-worker poll loop  \
                                                             → nexus-api POST /api/v1/risk/evaluate[/batch]  } risk-engine
                                                             → scripts/replay-risk.ts (historical)          /
                                                                → risk-rules (rule interpreter)
                                                                → risk-scoring (weighted 0-100 score)
                                                                → risk-explanations (reasoning trace, summary, recommendation)
                                                                → risk_assessments / risk_evidence / risk_history (persisted)
                                                          → decision-intelligence    [not yet implemented]
                                                          → trust-intelligence       [not yet implemented]
                                                          → explainability           [not yet implemented]
```

Risk evaluation is deliberately **not** wired into the synchronous
ingestion path or the stream processor - it is triggered either by
`nexus-worker`'s poll loop (the automatic path for normal ingestion), by an
explicit `POST /api/v1/risk/evaluate[/batch]` call (on-demand/manual), or
by `scripts/replay-risk.ts` (historical backfill). All three call the
exact same `@denarixx/risk-engine` functions, so behaviour is identical
regardless of trigger - see "Phase 4 status" below.

Ingestion (validate, persist, audit-log) is synchronous and is the point of
no return - an event is queryable as soon as `POST /api/v1/events` returns,
regardless of what happens downstream. Everything from the stream
processor onward is asynchronous, best-effort, and decoupled: a
correlation failure or a slow/overwhelmed stream subscriber never blocks
or fails ingestion (see `intelligence-pipeline.md` and
`apps/nexus-api/src/lib/streamProcessor.ts`).

## Deviations from the requested structure

- **One `risk-intelligence` package became five** (`risk-models`,
  `risk-rules`, `risk-scoring`, `risk-explanations`, `risk-engine`, Phase
  4). The Phase 4 spec named a single package per intelligence stage, but
  risk analysis has five genuinely separate reasons to change (the
  type/schema contract, the rule-DSL interpreter, the scoring formula, the
  explanation templates, and the orchestration/persistence layer), and
  collapsing them into one package would have made each concern harder to
  test in isolation. `risk-engine` is the one nexus-api/nexus-worker
  actually depend on; the other four are its internal building blocks,
  each independently unit-tested.
- **`risk-engine` (like `incident-intelligence` before it) imports
  `@denarixx/database` directly**, rather than exclusively going through
  `operational-memory` as this document's "Packages" section describes
  for intelligence packages in the aspirational/original sense. Risk
  Intelligence owns its own six tables (`risk_assessments`, `risk_rules`,
  `risk_evidence`, `risk_history`, `risk_annotations`, `risk_feedback`) -
  `operational-memory` has no reason to know these exist, so `risk-engine`
  queries them directly, the same precedent `incident-intelligence`
  already established for `correlation_groups`/`correlation_group_events`
  in Phase 3. It still only ever *reads* events/evidence through
  `operational-memory`'s exported query functions, never through raw SQL
  of its own.
- **Risk evaluation is not part of the synchronous ingestion path or the
  stream processor.** The Phase 4 spec asks for automatic evaluation of
  "new events, new correlations, timeline updates" - this is implemented
  as a separate `nexus-worker` polling loop over
  `events.riskEvaluatedAt IS NULL`, not as another stage bolted onto
  `streamProcessor.ts`. This keeps risk evaluation's latency and failure
  modes fully decoupled from both ingestion (which must stay fast and
  always-succeed) and live-bus delivery (which must stay real-time) - see
  "Phase 4 status" below for the reasoning in full.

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

## Phase 4 status: Risk Intelligence Engine

Phase 4 adds the first real intelligence layer - deterministic, rule-based
risk detection over already-validated, already-correlated events. As with
Phase 3's correlation engine, this is explicitly **not** an LLM and
**not** generative AI: every field on a `RiskAssessment` is either a
direct copy of persisted data, a value computed by a pure function of that
data, or a template string interpolated from both - nothing is invented,
nothing is sampled, and the same input always produces the same output
(see "Determinism" below).

### Package responsibilities

- **`risk-models`** - the Zod contract every other risk package agrees on:
  `RiskLevel`, `RiskCategory` (10 built-ins plus arbitrary custom tenant
  categories), the `ConditionNode` rule DSL, `RiskRuleDefinition`,
  `RiskScoringWeights`/`RiskLevelThresholds` (with documented defaults),
  `RiskEvidenceItem`, `ReasoningTraceStep`, and the `RiskAssessment` shape
  itself (exactly the field list the Phase 4 spec requires).
- **`risk-rules`** - `evaluateConditionTree`, a single generic interpreter
  for the AND/OR/NOT condition trees stored in `risk_rules.conditions`.
  No rule's specific thresholds live in application code, only this
  interpreter does; rules are pure data. Includes `DEFAULT_RISK_RULES`,
  three illustrative rules matching the spec's own worked example
  (temperature/pressure/sensor-disagreement).
- **`risk-scoring`** - `computeRiskScore`, a deterministic weighted
  average across 9 named factors (see "Scoring algorithm" below),
  `scoreToRiskLevel` (configurable non-decreasing thresholds), and
  `computeConfidence` (evidence quantity × quality, computed independently
  of the score itself so a low-evidence CRITICAL assessment is still
  flagged as low-confidence rather than silently conflated with a
  well-evidenced one).
- **`risk-explanations`** - `buildReasoningTrace`/`buildSummary`/
  `buildRecommendation`, all template-filled from already-computed
  rule-match, condition-trace, scoring-factor, and evidence data. Never
  calls a model of any kind.
- **`risk-engine`** - orchestrates the above against the database:
  gathers an event's correlation group and system criticality context,
  evaluates every enabled tenant rule, persists one assessment per matched
  rule via upsert-by-pattern (see "Persistence" below), and exposes reads,
  rule CRUD/seeding, and historical replay.

### Rule engine design

A rule is stored data (`risk_rules` row), not code: `name`, `description`,
`category`, `riskType`, `baseRiskLevel`, `enabled`, `windowMinutes`, and a
`conditions` tree (jsonb). The tree is built from five leaf kinds -
`fieldCompare` (`>`, `>=`, `<`, `<=`, `==`, `!=` against an event or system
field), `fieldExists`, `severityAtLeast`, `correlationSizeAtLeast`, and
`fieldVariance` (numeric disagreement across a correlation group, with a
tolerance and a minimum sample count) - composed with `all`/`any`/`not`
nodes to arbitrary depth. `evaluateConditionTree` walks this tree
generically and returns a full trace (`ConditionTraceNode`) recording
every node's match/no-match outcome and the actual field value it
compared, whether or not that branch ultimately mattered - so a rule that
*didn't* fire is just as explainable as one that did. The spec's own
worked example -
"IF temperature > threshold AND pressure abnormal AND sensor disagreement
within 10 minutes THEN High Operational Risk" - is `DEFAULT_RISK_RULES`'
first entry, expressed exactly as this tree shape.

Per-tenant configuration (thresholds, rule enable/disable, weight
overrides, categories, alert threshold) lives in `risk_rules.enabled`/
`risk_rules.weightOverrides` per rule, plus `@denarixx/risk-models`'
`RiskTenantConfig` shape (`weights`, `levelThresholds`,
`criticalityMultipliers`, `alertThresholdLevel`) for tenant-wide scoring
configuration, currently applied via `DEFAULT_RISK_TENANT_CONFIG` with
per-rule `weightOverrides` as the override mechanism; a dedicated
`PATCH`-style tenant-config endpoint is recommended Phase 5 work (see the
final report).

### Scoring algorithm

`computeRiskScore` averages 9 factors, each independently normalized to
[0, 1] and weighted (defaults sum to 1.0):

| Factor | What it measures | Normalization |
| --- | --- | --- |
| `severity` | the triggering event's own severity | rank / (levels - 1) |
| `frequency` | how many times this pattern has recurred recently | linear, capped |
| `recurrence` | prior `risk_history` entries for this exact assessment | linear, capped |
| `timeDecay` | freshness of the triggering event | exponential half-life (360 min default) |
| `correlationSize` | size of the event's correlation group | linear, capped |
| `evidenceStrength` | average reliability of cited evidence | direct average |
| `systemCriticality` | the owning system's operator-set tier | `standard`/`elevated`/`critical` → 0.4/0.7/1.0 |
| `historicalOccurrence` | how often this risk type has occurred for this system/entity before | linear, capped |
| `activeIncidentOverlap` | how many other active assessments overlap this system right now | linear, capped |

The weighted average is rounded to an integer 0-100 score; `scoreToRiskLevel`
then maps it to `NONE`/`LOW`/`MEDIUM`/`HIGH`/`CRITICAL` via configurable,
non-decreasing thresholds (defaults: 0/20/40/65/85). `confidence` is
**not** derived from the score - it is computed separately from evidence
quantity and quality, so score and confidence can disagree (e.g. a
CRITICAL score backed by only one low-reliability evidence item correctly
surfaces as CRITICAL + low confidence, not silently upgraded or
downgraded).

### Evidence model

Every assessment's `supportingEvidence` cites, per matched rule
evaluation: one `event`-kind item per correlation-group member, one
`correlation`-kind item when the triggering event belongs to a
correlation group, and one `sensorValue`-kind item per matched
`fieldCompare`/`fieldVariance` condition, citing the specific event and
field value that satisfied it. Evidence rows are **append-only** in
`risk_evidence` - every evaluation pass adds to an assessment's evidence
history rather than replacing it, so the full evidentiary record survives
across re-evaluations.

### Explanation model

`reasoningTrace` is a flat, ordered list of steps: which rule matched,
every condition node evaluated (matched and unmatched), every scoring
factor's raw value/normalized value/weight/contribution, and every
evidence item cited - in that order, so a human (or the console) can
replay exactly why an assessment says what it says. `summary` and
`recommendation` are deterministic string templates over that same
already-computed data (`RECOMMENDATION_TEMPLATES` is a
`Record<RiskLevel, (input) => string>` lookup) - never a model call, and
identical inputs always produce byte-identical output (verified by a
determinism test in `risk-explanations`).

### Persistence: upsert-by-pattern

Exactly one **active** `risk_assessments` row exists per unique
`(tenantId, systemId, entityId, riskType)` combination. Re-evaluation
(from any of the three trigger paths) either creates that row or
re-affirms it - merging `contributingEventIds`/`affectedSystems`/
`affectedEntities`/`affectedAssets` via set union, updating the score/
level/confidence/reasoning/summary/recommendation, and always appending
exactly one `risk_history` row (an append-only audit trail of every score/
level/status transition). This makes repeated evaluation of the same
event, batch re-processing, and historical replay all safe to run more
than once without producing duplicate "risks" for the same underlying
pattern.

### Determinism

Every risk-engine function takes `now` as an explicit, optional, injected
parameter (defaulting to the real clock only at the outermost call) rather
than reading `Date.now()`/`new Date()` internally - the same event data
evaluated with the same `now` always produces the same score, level,
confidence, and text, which is what makes historical replay meaningful and
what every scoring/explanation package's determinism tests verify
directly (identical inputs, repeated calls, byte-identical output).

### Sequence: automatic evaluation (the common path)

```
Event Gateway              nexus-worker              risk-engine                  Postgres
     |                          |                          |                          |
POST /api/v1/events             |                          |                          |
     |--insert events row------------------------------------------------------------>|
     |  (riskEvaluatedAt=NULL)  |                          |                          |
     |<--201 StoredEvent--------|                          |                          |
     |                          |--poll: riskEvaluatedAt IS NULL, LIMIT batchSize----->|
     |                          |<--pending events---------------------------------|
     |                          |--resolve TenantContext (any active API key)-------->|
     |                          |--evaluateRiskForEvent(tenant, eventId)------------->|
     |                          |                          |--gather event + correlation group + system criticality-->|
     |                          |                          |--list enabled risk_rules-------------------------------->|
     |                          |                          |--evaluateRules (risk-rules interpreter, in-memory)      |
     |                          |                          |--for each match: computeRiskScore (risk-scoring)        |
     |                          |                          |--buildReasoningTrace/Summary/Recommendation (risk-explanations)|
     |                          |                          |--persistMatchedRule: upsert risk_assessments,           |
     |                          |                          |  insert risk_history + risk_evidence (one transaction)-->|
     |                          |                          |--markEventRiskEvaluated (riskEvaluatedAt = now)--------->|
     |                          |<--RiskAssessment[]-------|                          |
```

### Sequence: on-demand evaluation and reads (nexus-api)

```
Client                     nexus-api                  risk-engine                  Postgres
  |                            |                            |                            |
  |--POST /api/v1/risk/evaluate {eventId}------------------>|                            |
  |                            |--riskEngine.evaluateRiskForEvent(tenant, eventId)------->|
  |                            |                            |  (same path as above)       |
  |                            |<--RiskAssessment[]----------|                            |
  |<--200 ApiSuccess<RiskAssessment[]>-----------------------|                            |
  |                            |                            |                            |
  |--GET /api/v1/risk/:riskId----------------------------->|                            |
  |                            |--getRiskAssessment(tenant, riskId)---------------------->|
  |                            |<--RiskAssessment | null-----|                            |
  |<--200 data | 404 NOT_FOUND--|                            |                            |
```

### Database schema (Phase 4 additions - migration `0002`)

Two columns on existing tables:

- `systems.criticality` (text, default `"standard"`) - an operator-set
  tier (`standard`/`elevated`/`critical`) feeding the `systemCriticality`
  scoring factor; defaults on auto-registration, changeable directly today
  (no dedicated endpoint yet - see recommended Phase 5 work).
- `events.riskEvaluatedAt` (nullable timestamp, indexed) - `NULL` means
  "not yet evaluated"; this is the sole queue signal `nexus-worker`'s poll
  loop reads. Never set by the synchronous ingestion path.

Six new tables:

- **`risk_rules`** - `id, tenantId, name, description, category, riskType,
  baseRiskLevel, enabled, windowMinutes, conditions (jsonb), weightOverrides
  (jsonb, nullable), createdAt, updatedAt`. Indexes on `tenantId`,
  `riskType`, `enabled`.
- **`risk_assessments`** - `id, tenantId, systemId, entityId (nullable),
  riskType, category, riskLevel, riskScore, confidence, status,
  summary, recommendation, contributingEventIds (uuid[]),
  correlationGroupId (nullable FK), reasoningTrace (jsonb),
  affectedAssets/Systems/Entities (text[]), nextEvaluationTime (nullable),
  createdAt, updatedAt`. Indexes on `tenantId`, `systemId`, `entityId`,
  `riskType`, `riskLevel`, `status`, `createdAt`, `correlationGroupId`,
  `nextEvaluationTime`.
- **`risk_evidence`** - `id, riskId (FK), tenantId (FK), kind, refId,
  description, value (jsonb, nullable), weight, createdAt`. Append-only -
  never updated or replaced, only inserted. Indexes on `riskId`,
  `tenantId`.
- **`risk_history`** - `id, riskId (FK), tenantId (FK), previousScore,
  newScore, previousLevel, newLevel, previousStatus, newStatus,
  changeReason, createdAt`. Append-only audit trail; one row per
  evaluation pass that touched an assessment. Indexes on `riskId`,
  `tenantId`, `createdAt`.
- **`risk_annotations`** - `id, riskId (FK), tenantId (FK),
  authorApiKeyId (FK), note, createdAt`. Human-authored notes on an
  assessment; not yet exposed over the API (see recommended Phase 5 work).
- **`risk_feedback`** - `id, riskId (FK), tenantId (FK), apiKeyId (FK),
  feedback (`confirmed`/`false_positive`/`needs_review`), comment
  (nullable), createdAt`. Structured operator feedback on an assessment's
  correctness; not yet exposed over the API (see recommended Phase 5
  work).

All FKs cascade on their owning `tenantId`/`riskId` except
`risk_assessments.correlationGroupId`, which sets `NULL` on delete (an
assessment must survive its correlation group being pruned).
