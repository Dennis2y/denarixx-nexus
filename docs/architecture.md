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
- **decision-models**, **decision-policies**, **decision-ranking**,
  **decision-simulator**, **decision-engine** - the Decision Intelligence
  stage (Phase 5; see `intelligence-pipeline.md` and this document's
  Phase 5 status below), split the same way risk's five packages are.
- **explanation-models**, **evidence-engine**, **reasoning-engine**,
  **narrative-generator**, **explainability-engine** - the Explainability
  Engine (Phase 6; see this document's Phase 6 status below). Deterministic
  and evidence-backed by construction: no package in this stage calls a
  model or generates free text outside a fixed template.
- **trust-models**, **evidence-quality**, **source-reliability**,
  **conflict-analysis**, **trust-scoring**, **trust-engine** - the Trust &
  Confidence Engine (Phase 7; see this document's Phase 7 status below).
  Deterministic by construction, same as Explainability: no package in
  this stage calls a model, and every dimension is a documented,
  reproducible function of already-computed Phase 6 data. The original
  single-package `trust-intelligence` stub (reserved in Phase 1) is left
  untouched, the same deliberate-non-removal precedent every prior
  intelligence stage set.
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
                                                          → risk_assessments.decisionEvaluatedAt = NULL (queued)
                                                             → nexus-worker poll loop  \
                                                             → nexus-api POST /api/v1/decision/evaluate[/batch]  } decision-engine
                                                                → decision-policies (policy interpreter)
                                                                → decision-ranking (weighted candidate scoring)
                                                                → decision-simulator (what-if simulation)
                                                                → decision_assessments / decision_options / decision_history (persisted)
                                                          → risk_assessments.explainedAt / decision_assessments.explainedAt = NULL (queued)
                                                             → nexus-worker poll loop  \
                                                             → nexus-api POST /api/v1/explain/risk|decision/:id  } explainability-engine
                                                                → evidence-engine (citation building + grounding validation)
                                                                → reasoning-engine (6-type reasoning chain, rule/policy matches)
                                                                → narrative-generator (5 audience narratives)
                                                                → explanations / reasoning_steps / evidence_links / rule_matches / policy_matches / decision_traces / risk_traces (persisted)
                                                          → risk_assessments.trustedAt / decision_assessments.trustedAt = NULL (queued, once explainedAt is set)
                                                             → nexus-worker poll loop  \
                                                             → nexus-api POST /api/v1/trust/risk|decision/:id  } trust-engine
                                                                → evidence-quality (evidence-quantity dimension)
                                                                → source-reliability (source-reliability dimension)
                                                                → conflict-analysis (agreement, freshness, conflict-penalty dimensions + conflict/gap detection)
                                                                → trust-scoring (weighted 0-1 score + 5-level rating)
                                                                → trust_assessments / trust_factors / trust_conflicts (persisted)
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
- **One `decision-intelligence` package became five** (`decision-models`,
  `decision-policies`, `decision-ranking`, `decision-simulator`,
  `decision-engine`, Phase 5) - the same reasoning as risk's five-package
  split above, one package per genuinely separate concern (type/schema
  contract, policy interpreter, ranking/scoring formula, what-if
  simulator, orchestration/persistence layer). `decision-engine` is the
  one nexus-api/nexus-worker depend on.
- **`decision-engine` imports `@denarixx/risk-engine` directly** (for
  `getRiskAssessment`) rather than re-reading `risk_assessments` with its
  own query - the Decision Intelligence Engine's whole job is to consume
  already-produced Risk Assessments, so reusing risk-engine's own
  tenant-scoped, evidence-hydrated read is the correct dependency
  direction (Decision depends on Risk, never the reverse), not a shortcut.
- **No dedicated `maintenance_windows` table exists in Phase 5** - the
  Phase 5 spec's own 7-table list for the Decision Intelligence Engine
  does not include one, so `decision-policies`' `inMaintenanceWindow`
  condition is fully implemented and tested, but `decision-engine` always
  supplies an empty window list today (documented in `context.ts`). A
  tenant-configurable maintenance-window surface is natural Phase 6+ work,
  not a silent gap - see "Known limitations" in the Phase 5 completion
  report.
- **No dedicated `decision_evidence` table exists either**, for the same
  reason (the spec's own table list omits it) - a decision's supporting
  evidence is stored as jsonb directly on `decision_assessments`, the same
  way `risk_assessments.reasoningTrace` is jsonb rather than a separate
  table.
- **One `explainability-engine` package became five** (`explanation-models`,
  `evidence-engine`, `reasoning-engine`, `narrative-generator`,
  `explainability-engine`, Phase 6) - the same reasoning as risk's and
  decision's five-package splits above, one package per genuinely separate
  concern (type/schema contract, evidence citation/grounding, reasoning
  chain assembly, narrative templating, orchestration/persistence layer).
  `explainability-engine` is the one nexus-api/nexus-worker depend on.
- **The Phase 1 reserved `packages/explainability` stub package was left
  untouched, not renamed into the Phase 6 deliverable.** Phase 1 reserved
  a package boundary named `explainability` for this stage; the Phase 6
  spec's own package list names five differently-named packages instead
  (`explainability-engine` among them). Rather than silently repurpose or
  delete the Phase 1 stub, it was left in place exactly as Phase 1 built
  it (`PACKAGE_NAME` export + one test) and the five Phase 6 spec'd
  packages were added alongside it. Nothing depends on the stub; it is
  effectively dead and a natural cleanup candidate in a later phase.
- **`explainability-engine` imports `@denarixx/risk-engine` and
  `@denarixx/decision-engine` directly** (for `getRiskAssessment`,
  `getDecisionAssessment`, `listAllRules`, `listAllPolicies`) rather than
  re-reading their tables with its own queries - the same
  consume-not-duplicate dependency direction `decision-engine` already
  established toward `risk-engine` in Phase 5 (Explainability depends on
  Risk and Decision, never the reverse).
- **`reasoning-engine`'s reasoning chain re-cites, never recomputes,
  `risk-explanations`'/`decision-engine`'s own already-persisted
  reasoning traces.** A risk assessment's `rule_matched` step and a
  decision's `policy_evaluated`/`option_ranked` steps are read directly
  off `risk_assessments.reasoningTrace`/`decision_assessments.reasoningTrace`
  and re-projected into the six canonical trace types
  (rule/risk/policy/decision/timeline/correlation); no rule or policy is
  re-evaluated by explainability-engine itself.
- **No dedicated raw timeline/correlation queue exists for the Phase 6
  background worker** - `explainPolling` polls
  `risk_assessments.explainedAt IS NULL` and
  `decision_assessments.explainedAt IS NULL` only, the same scoped-down
  choice `decisionPolling` already made for Phase 5 (polling
  `risk_assessments.decisionEvaluatedAt IS NULL` rather than raw events).
  A timeline/correlation change that actually matters already surfaces as
  a risk or decision re-evaluation upstream, so it is still covered
  end-to-end; see "Phase 6 status" below for the one carried-over
  staleness caveat this inherits from Phase 5.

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

## Phase 5 status: Decision Intelligence Engine

Phase 5 adds the second intelligence layer - deterministic, policy-driven,
explainable decision-making over completed Risk Assessments. Exactly like
Phase 4, this is explicitly **not** an LLM and **not** generative AI:
every candidate action's numbers come from a fixed, documented lookup
table (`@denarixx/decision-ranking`'s `DECISION_TYPE_PROFILES`) or a plain
average of real recorded feedback, every policy is stored data interpreted
by a generic tree-walker, and the same input always produces the same
output.

### Package responsibilities

- **`decision-models`** - the Zod contract every other decision package
  agrees on: `DecisionAssessment` (the exact Phase 5 output field list),
  `DecisionOption`, the `PolicyConditionNode` DSL (6 leaf kinds:
  `fieldCompare`, `fieldExists`, `riskLevelAtLeast`, `inMaintenanceWindow`,
  `timeOfDayBetween`, `dayOfWeekIn`), `DecisionPolicyDefinition`,
  `DecisionRankingWeights` (10 named factors, matching the spec's ranking
  section exactly), `TradeOffAnalysis`, `ExecutionConstraints`,
  `DecisionHistoryEntry`, `DecisionFeedbackRecord`, and
  `DecisionSimulationResult`.
- **`decision-policies`** - `evaluatePolicyConditionTree`, a single
  generic interpreter for the AND/OR/NOT policy condition trees stored in
  `decision_policies.conditions` (no policy's specific thresholds live in
  application code), plus `evaluatePolicies` which folds every matching
  policy's effect (`allow`/`block`/`require_approval`/`adjust_priority`)
  into one outcome per candidate - `block` always wins regardless of
  ordering. Includes `DEFAULT_DECISION_POLICIES`, three illustrative
  policies covering the spec's approval/maintenance-window/time-based
  categories.
- **`decision-ranking`** - `DECISION_TYPE_PROFILES` (the deterministic
  per-decision-type effectiveness/cost table for all 14 built-in decision
  types, see "Ranking algorithm" below), `scoreCandidate`/`rankCandidates`
  (the weighted-scoring formula across the spec's exact 10 ranking
  factors), and `toDecisionOption` (maps a ranked candidate to the
  persisted/public shape).
- **`decision-simulator`** - `simulateDecision`, a deterministic what-if
  projection reusing `decision-ranking`'s same profile table (so a
  simulation and an actual ranked option for the same `decisionType` are
  always numerically consistent with each other), plus
  `@denarixx/risk-scoring`'s `scoreToRiskLevel` for the projected level.
- **`decision-engine`** - orchestrates the above against the database:
  generates >= 2 candidate `decisionType`s per risk level, evaluates
  tenant decision policies against each, ranks the policy-compliant
  survivors, builds the trade-off analysis/reasoning trace/evidence
  citation, derives priority and execution constraints, and persists
  transactionally (see "Persistence" below). Also exposes reads,
  human-approval resolution, feedback recording, policy CRUD/seeding, and
  safe historical replay.

### Option generation and ranking algorithm

`generateCandidateDecisionTypes(riskLevel)` is a fixed, documented lookup
table (`decision-engine/candidates.ts`) mapping each of the 5 `RiskLevel`s
to 3-6 candidate `decisionType`s, always including the essentially
never-blocked `"Monitor"` baseline - satisfying the spec's "never generate
only one option" rule structurally, not just by convention. The spec's own
worked escalation chain (Restart -> Replace -> Escalate -> Monitor ->
Shutdown) is exactly the `HIGH`/`CRITICAL` rows of this table.

Each candidate is scored by `decision-ranking`'s `scoreCandidate`: the 10
spec'd factors (risk reduction, implementation cost, operational impact,
estimated downtime, confidence, historical effectiveness, policy
compliance, business priority, time sensitivity, tenant preference) are
each mapped to a `[0, 1]` "goodness" value (inverting the ones where lower
is better, e.g. cost/downtime), then combined via a tenant-configurable
weighted sum (`DecisionRankingWeights`, defaults documented in
`decision-models`) and scaled to an integer 0-100 `decisionScore`.
Candidates are sorted score-descending, ties broken by risk reduction then
`decisionType` alphabetically - fully deterministic regardless of input
array order (verified directly by a determinism test). Rank 1 becomes
`recommendedAction`; every other survivor becomes an `alternativeActions`
entry, and every survivor (not just the winner) gets a `tradeOffAnalysis`
entry, per the spec's explicit requirement.

`businessPriority` is derived from the owning system's criticality tier
(reusing `@denarixx/risk-models`' own `DEFAULT_CRITICALITY_MULTIPLIERS` -
no second table invented); `timeSensitivity` is derived from the risk
assessment's `riskLevel`. `historicalEffectiveness` is a plain average of
real `decision_feedback` records for that tenant + `decisionType` (neutral
0.5 when no feedback exists yet) - not an ML/LLM-inferred weight.

### Policy engine design

A policy is stored data (`decision_policies` row), not code - the same
"rules are data, not code" pattern Phase 4's `risk_rules` established.
`decisionType`, `decisionStatus`, and every other spec-listed policy
category (tenant-specific, system-specific, time-based, maintenance
windows, regulatory constraints, approval requirements, custom business
logic) are all expressed through the same generic `PolicyConditionNode`
tree + `effect`/`effectParams` shape - `policyType` is a free descriptive
label, never a different code path. `decision-engine` runs every enabled
policy (sorted by `priority` ascending) against every surviving candidate
before ranking; a `block` effect removes that candidate from the option
set entirely (never offered, not even as an alternative); `require_approval`
attaches an `ApprovalRequirement` that both drives `decisionStatus`
(`proposed` vs `pending_approval`) and seeds `decision_approvals` rows;
`adjust_priority` shifts the resulting decision's priority.

### Trade-off, reasoning, and evidence

`tradeOffAnalysis` is built for every ranked candidate (winner and
alternatives alike) from that candidate's own profile-table pros/cons -
"every recommendation must explain trade-offs" means trade-offs across the
full option set, not just the one that won. `reasoningTrace` is a flat,
ordered list of 6 deterministic steps (risk assessment reviewed, options
generated, policies evaluated, options ranked, trade-offs analyzed,
evidence cited), template-built from already-computed data exactly like
Phase 4's `risk-explanations`. `supportingEvidence` cites the source risk
assessment, every one of its own evidence items, and every policy that
actually matched and influenced the outcome.

### Persistence: upsert-by-pattern, with an approval-integrity guard

Exactly one `decision_assessments` row exists per unique `(tenantId,
riskAssessmentId)` pair (a unique index enforces this at the database
level). Re-evaluation updates that row in place and always appends exactly
one `decision_history` row - the same append-only-audit-trail convention
Phase 4 established. The one deliberate divergence from Phase 4's simpler
"always update in place" rule: **a decision whose status is already
`approved` or `executed` is never silently overwritten.** A materially
different re-evaluation in that case is recorded as a `decision_history`
entry only (`"...was recorded as superseded"`), leaving the human-approved/
executed row itself untouched - risk assessments carry no such guard
because no human ever approves a risk assessment, but a decision can be,
so this integrity rule is Decision-specific.

`decision_options` (the full candidate set backing `GET
/api/v1/decision/:decisionId/options`) is replaced wholesale on every
fresh evaluation - it reflects only the latest evaluation, unlike
`decision_history`'s append-only audit trail, since the spec's own
7-table list gives `decision_options` no separate versioning requirement.
`decision_approvals` rows are reconciled additively: a newly-required
role gets a new `pending` row; an existing approval's disposition is never
touched by re-evaluation, only by `resolveDecisionApproval`.

### Human approval workflow

`resolveDecisionApproval` (approve or reject one required-approval slot)
propagates onto the parent decision: any single rejection immediately
rejects the whole decision; the decision only moves to `approved` once
every required approval slot has been approved. Every transition writes a
`decision_history` row with `actor: "api_key:<id>"`, matching
`operational-memory`'s `audit_logs` actor convention. An already-resolved
approval cannot be resolved again (throws, surfaced as `409 CONFLICT` over
HTTP) - an approval decision, once made, is not silently overwritten,
mirroring the same integrity principle `decision_assessments`' own status
guard applies at the decision level.

### Determinism

Exactly Phase 4's rule: every decision-engine/decision-simulator function
takes `now` as an explicit, optional, injected parameter rather than
reading the real clock internally, so the same risk assessment plus the
same tenant configuration evaluated with the same `now` always produces
the same `decisionType`, `decisionScore`, `priority`, reasoning trace, and
text - verified directly by determinism tests in `decision-ranking` and
`decision-simulator` (identical inputs, repeated calls, byte-identical
output), and what makes `replayHistoricalDecisionEvaluation` meaningful.

### Sequence: automatic evaluation (the common path)

```
risk-engine                nexus-worker              decision-engine               Postgres
     |                          |                          |                          |
persistMatchedRule--------------------------------------------------------------------->|
     |  (decisionEvaluatedAt=NULL on risk_assessments)      |                          |
     |                          |--poll: decisionEvaluatedAt IS NULL, LIMIT batchSize-->|
     |                          |<--pending risk assessments------------------------|
     |                          |--resolve TenantContext (any active API key)-------->|
     |                          |--evaluateDecisionForRiskAssessment(tenant, riskId)->|
     |                          |                          |--gather risk assessment (via risk-engine) + system criticality-->|
     |                          |                          |--generate candidate decisionTypes for this riskLevel            |
     |                          |                          |--evaluatePolicies per candidate (decision-policies, in-memory)  |
     |                          |                          |--rankCandidates (decision-ranking, in-memory)                   |
     |                          |                          |--build reasoning trace / evidence / trade-offs                  |
     |                          |                          |--upsert decision_assessments, replace decision_options,         |
     |                          |                          |  insert decision_history + decision_approvals (one transaction)>|
     |                          |                          |--mark risk_assessments.decisionEvaluatedAt = now--------------->|
     |                          |<--DecisionAssessment | null-|                          |
```

### Sequence: on-demand evaluation, approval, and reads (nexus-api)

```
Client                     nexus-api                  decision-engine               Postgres
  |                            |                            |                            |
  |--POST /api/v1/decision/evaluate {riskAssessmentId}------>|                            |
  |                            |--decisionEngine.evaluateDecisionForRiskAssessment-------->|
  |                            |                            |  (same path as above)       |
  |                            |<--DecisionAssessment | null--|                            |
  |<--200 data | 404 NOT_FOUND-|                            |                            |
  |                            |                            |                            |
  |--GET /api/v1/decision/:decisionId/approvals------------->|                            |
  |                            |--listDecisionApprovals(tenant, decisionId)--------------->|
  |                            |<--DecisionApproval[] | null--|                            |
  |--POST .../approvals/:approvalId/resolve {status}-------->|                            |
  |                            |--resolveDecisionApproval(tenant, decisionId, approvalId)->|
  |                            |                            |  (transactional: approval row + decision status + history)>|
  |                            |<--DecisionApproval | 409 (already resolved)---|            |
  |<--200 data | 409 CONFLICT--|                            |                            |
```

### Database schema (Phase 5 additions - migrations `0003`/`0004`)

One column on an existing table:

- `risk_assessments.decisionEvaluatedAt` (nullable timestamp, indexed) -
  `NULL` means "no decision generated yet"; the sole queue signal
  `nexus-worker`'s decision-evaluation poll loop reads, exactly mirroring
  `events.riskEvaluatedAt`'s role for Phase 4. See "Known limitations" in
  the Phase 5 completion report for the one documented staleness caveat
  (only a risk assessment's *first* evaluation is auto-queued today).

Seven new tables:

- **`decision_assessments`** - `id, tenantId, systemId, entityId
  (nullable), riskAssessmentId (FK), decisionType, decisionStatus,
  decisionScore, confidence, priority, recommendedAction (jsonb),
  alternativeActions (jsonb), reasoningTrace (jsonb), supportingEvidence
  (jsonb), tradeOffAnalysis (jsonb), estimatedImpact, estimatedCost,
  estimatedBenefit, estimatedRiskReduction, requiredApprovals (jsonb),
  rollbackStrategy, executionConstraints (jsonb), createdAt, updatedAt`.
  Unique index on `(tenantId, riskAssessmentId)`; indexes on `tenantId`,
  `systemId`, `entityId`, `decisionType`, `decisionStatus`, `priority`,
  `createdAt`, `riskAssessmentId`.
- **`decision_options`** - `id, decisionId (FK), tenantId (FK),
  decisionType, description, pros (text[]), cons (text[]),
  estimatedImpact, estimatedCost, estimatedBenefit, estimatedRiskReduction,
  policyCompliant, requiredApprovals (jsonb), rankScore, rank,
  isRecommended, createdAt`. Replaced wholesale on every fresh evaluation.
  Indexes on `decisionId`, `tenantId`, `rank`.
- **`decision_policies`** - `id, tenantId, name, description, policyType,
  conditions (jsonb), effect, effectParams (jsonb, nullable), enabled,
  priority, createdAt, updatedAt`. Indexes on `tenantId`, `policyType`,
  `enabled`, `priority`.
- **`decision_history`** - `id, decisionId (FK), tenantId (FK),
  previousStatus, newStatus, previousDecisionType, newDecisionType,
  previousScore, newScore, changeReason, actor, createdAt`. Append-only
  audit trail. Indexes on `decisionId`, `tenantId`, `createdAt`.
- **`decision_feedback`** - `id, decisionId (FK), tenantId (FK),
  apiKeyId (FK), feedback (`effective`/`ineffective`/
  `partially_effective`/`needs_review`), comment (nullable), createdAt`.
  Feeds `historicalEffectiveness`'s average; not consumed synchronously by
  anything else, the same "no self-reinforcing adjustment" boundary
  `risk_feedback` documents. Indexes on `decisionId`, `tenantId`.
- **`decision_simulations`** - `id, tenantId, decisionId (FK, nullable,
  set null on delete), riskAssessmentId (FK), decisionType,
  expectedOutcome, estimatedRiskReduction, estimatedOperationalImpact,
  assumptions (text[]), createdAt`. Indexes on `tenantId`, `decisionId`,
  `riskAssessmentId`, `createdAt`.
- **`decision_approvals`** - `id, decisionId (FK), tenantId (FK),
  apiKeyId (FK, nullable, set null on delete), role, status
  (`pending`/`approved`/`rejected`), comment (nullable), createdAt,
  updatedAt`. Indexes on `decisionId`, `tenantId`, `status`.

All FKs cascade on their owning `tenantId`/`decisionId` except
`decision_simulations.decisionId` and `decision_approvals.apiKeyId`,
which set `NULL` on delete (a simulation or an already-recorded approval
should survive its referenced decision/API-key being removed).

Five new enums, all derived from the same const arrays
`@denarixx/decision-models` exports (never duplicated):
`decision_status`, `decision_priority`, `decision_policy_effect`,
`decision_feedback_type`, `decision_approval_status`.

## Phase 6 status: Explainability Engine

Phase 6 adds a deterministic, evidence-backed Explainability Engine that
explains every Risk Assessment and every Decision Assessment already
produced by Phases 4/5. It is explicitly **not** an LLM and calls no
model of any kind: every sentence in every narrative is a fixed template
filled with already-computed, already-persisted data, and every statement
is traceable back to a concrete evidence citation. Re-running generation
against the same subject at the same point in time always produces
byte-identical output (aside from the assigned `explanationId`).

### Package responsibilities

- **`explanation-models`** - the Zod contract layer: `ExplainabilityReport`
  (the full output, 25 fields), `ReasoningStep`/`ReasoningChain` (the six
  `REASONING_TRACE_TYPES`: `rule`, `risk`, `policy`, `decision`,
  `timeline`, `correlation`), `EvidenceLink` (the seven
  `EVIDENCE_SOURCE_TYPES`: `event`, `correlation_group`, `timeline`,
  `risk_rule`, `risk_assessment`, `decision_policy`, `historical_decision`),
  `RuleMatch`, `PolicyMatch`, `Narrative`/`NARRATIVE_AUDIENCES` (the five
  audiences: `executive`, `technical`, `operator`, `auditor`,
  `developer_summary`), and `VisualGraph`/`VISUAL_GRAPH_TYPES` (the five
  graph types: `decision_tree`, `reasoning_graph`, `timeline_graph`,
  `evidence_graph`, `dependency_graph`).
- **`evidence-engine`** - turns already-existing data (a risk assessment's
  own `supportingEvidence`, a decision's own `supportingEvidence`, a
  correlation group, a timeline window, a risk rule, decision policies)
  into stable, deterministically-`id`'d `EvidenceLink` rows
  (`evidenceLinkId(sourceType, sourceId)` - never random). Also owns
  `validateEvidenceGrounding`, which enforces the spec's hard rule ("No
  explanation may reference information that does not exist") by checking
  every link's `(sourceType, sourceId)` against a known-ids index built
  directly from the real context objects gathered for that subject -
  throwing `EvidenceIntegrityError` (never silently dropping) on any
  dangling reference.
- **`reasoning-engine`** - assembles the ordered reasoning chain and the
  rule/policy match records. `buildReasoningChain` re-projects
  already-computed facts into the worked example the Phase 6 spec
  describes (Event → Correlation → Risk Rule → Risk Score → Decision
  Policy → Decision Ranking/Recommendation), omitting any step whose
  underlying data is absent rather than fabricating it. `buildRuleMatches`
  and `buildPolicyMatches` reconstruct match records directly from
  `risk_assessments.reasoningTrace`/`decision_assessments.reasoningTrace`
  and the live rule/policy definitions - nothing is re-evaluated.
- **`narrative-generator`** - five deterministic, template-filled
  narratives per report (`generateNarratives`), each targeting a
  different audience (business summary, rule/policy/scoring detail,
  actionable next steps + rollback, evidence coverage + compliance,
  structural/debug counts). Mirrors `risk-explanations`' template
  philosophy exactly: string interpolation over concrete fields, never a
  model call.
- **`explainability-engine`** - the orchestration/persistence layer
  nexus-api/nexus-worker depend on, mirroring `decision-engine`'s file
  layout (`context.ts`, `build.ts`, `graphs.ts`, `limitations.ts`,
  `mappers.ts`, `persist.ts`, `evaluate.ts`, `reads.ts`, `replay.ts`,
  `memory.ts`). `context.ts` gathers a risk assessment (and, for a
  decision-subject explanation, its owning decision assessment too) plus
  the rule/policy/correlation-group/timeline data that produced it, by
  calling `risk-engine`/`decision-engine`/`incident-intelligence`/
  `operational-memory`'s own exported read functions - never by
  re-querying their tables directly. `build.ts` is the pure heart: given a
  gathered context, it deterministically assembles the full
  `ExplainabilityReport` (evidence, reasoning chain, matches, five
  narratives, five visual graphs, confidence, evidence completeness,
  contributing factors, limitations) with no database access at all.
  `persist.ts` is the only place anything is written.

### Reasoning chain design

Every `ReasoningStep` is tagged with exactly one of the six trace types
and carries `evidenceIds` pointing at real `EvidenceLink` entries (never
inline evidence). For a risk-only explanation the chain is
`[timeline?, correlation?, rule, risk]`; for a decision explanation it
extends to `[timeline?, correlation?, rule, risk, policy?, decision]` -
the decision explanation always covers *both* the risk and the decision
that reviewed it, since a decision cannot be understood without the risk
it responded to. `rule`/`risk` steps are always present because
risk-engine never persists an assessment without exactly one rule having
matched; `policy`/`decision` steps only appear when a decision exists.

### Evidence engine design

Every one of the seven evidence source types maps onto data a prior phase
already produced and persisted - nothing is synthesized. A risk
assessment's own `supportingEvidence` items (already required non-empty
by Phase 4) are re-projected 1:1; a decision's own `supportingEvidence`
items likewise; a correlation group, timeline window, matched rule, and
matched policies are each cited once. `dedupeEvidenceLinks` collapses
citations produced by more than one builder for the same underlying fact
(e.g. an event cited both via risk evidence and via a timeline window) to
one row. The one deliberately-scoped edge case: when the rule that
produced a risk assessment has since been deleted, the evidence citation
and reasoning step both fall back to the assessment's own snapshotted
`reasoningTrace` detail rather than failing - documented as a
`limitations` entry on the report itself, not silently swallowed.

### Narrative generator design

Five audiences, one deterministic template function each
(`buildExecutiveNarrative`, `buildTechnicalNarrative`,
`buildOperatorNarrative`, `buildAuditorNarrative`,
`buildDeveloperSummaryNarrative`), composed by `generateNarratives`. Every
value substituted in is a concrete field already present on the gathered
context or already-computed reasoning/evidence/match data - no free-text
generation, no model call, and (verified by test) the exact same input
always produces the exact same five strings.

### Visual reasoning graphs

`explainability-engine/graphs.ts` builds all five graph types
(`buildDecisionTreeGraph`, `buildReasoningGraph`, `buildTimelineGraph`,
`buildEvidenceGraph`, `buildDependencyGraph`) as a pure re-projection of
the report's own already-computed reasoning chain, evidence links, and
gathered context objects into `{ nodes, edges }` structures intended for
UI consumption (e.g. a force-directed or tree layout in nexus-console) -
no new computation happens in this file, only node/edge construction from
data assembled elsewhere.

### Persistence and the upsert-by-pattern convention

`explanations` is keyed one-active-row-per `(tenantId, subjectType,
subjectId)`, the same convention `risk_assessments`/`decision_assessments`
use, enforced by a DB unique index. `subjectId` is a plain, always-non-null
column (duplicating whichever of `riskAssessmentId`/`decisionAssessmentId`
is populated) rather than a Postgres partial index, since no precedent for
partial indexes exists elsewhere in this schema. The six child tables
(`reasoning_steps`, `evidence_links`, `rule_matches`, `policy_matches`,
`decision_traces`, `risk_traces`) are replaced wholesale on every
generation - the `explanations` row's own jsonb columns are the fast-read
source of truth; the child tables mirror them for per-row querying and
audit, exactly mirroring `decision_options`' "safe to replace wholesale
each time" convention. `evidence_links.reasoningStepId` is populated by
inverting each reasoning step's `evidenceIds` against the just-inserted
step rows' real ids, so `GET /api/v1/explain/:id/reasoning` can
reconstruct each step's `evidenceIds` correctly on read.

### Determinism

Exactly Phase 4/5's rule: every explainability-engine/reasoning-engine/
evidence-engine/narrative-generator function takes `now`/`asOf` as an
explicit, injected parameter rather than reading the real clock
internally, so the same gathered context evaluated with the same `now`
always produces the same reasoning chain, evidence links, matches,
narratives, graphs, and confidence/completeness scores - verified
directly by determinism tests (`replayExplanation` called twice against
the same context, asserted byte-identical) and what makes historical
replay meaningful.

### Sequence: automatic generation (the common path)

```
risk/decision-engine        nexus-worker           explainability-engine          Postgres
     |                          |                          |                          |
persist risk or decision------------------------------------------------------------->|
     |  (explainedAt=NULL on risk_assessments / decision_assessments)                 |
     |                          |--poll: explainedAt IS NULL, LIMIT batchSize (both queues)-->|
     |                          |<--pending risk + decision assessments-------------|
     |                          |--resolve TenantContext (any active API key)-------->|
     |                          |--generateExplanationFor{Risk,Decision}Assessment--->|
     |                          |                          |--gather context (risk/decision-engine, incident-intelligence, operational-memory)-->|
     |                          |                          |--build evidence links + validate grounding (evidence-engine)     |
     |                          |                          |--build reasoning chain + rule/policy matches (reasoning-engine)  |
     |                          |                          |--generate 5 narratives (narrative-generator)                     |
     |                          |                          |--build 5 visual graphs                                          |
     |                          |                          |--upsert explanations, replace all 6 child tables (one transaction)>|
     |                          |                          |--mark {risk,decision}_assessments.explainedAt = now------------->|
     |                          |<--ExplainabilityReport | null-|                          |
```

### Sequence: on-demand generation and reads (nexus-api)

```
Client                     nexus-api                explainability-engine          Postgres
  |                            |                            |                            |
  |--POST /api/v1/explain/risk/:riskAssessmentId------------>|                            |
  |                            |--explainabilityEngine.generateExplanationForRiskAssessment>|
  |                            |                            |  (same path as above)       |
  |                            |<--ExplainabilityReport | null-|                            |
  |<--200 data | 404 NOT_FOUND-|                            |                            |
  |                            |                            |                            |
  |--GET /api/v1/explain/:explanationId/reasoning------------>|                            |
  |                            |--getReasoningSteps(tenant, explanationId)----------------->|
  |                            |<--ReasoningStep[] | null-----|                            |
  |<--200 data | 404 NOT_FOUND-|                            |                            |
```

### Database schema (Phase 6 additions - migrations `0005`/`0006`)

Two columns on existing tables:

- `risk_assessments.explainedAt` (nullable timestamp, indexed) - `NULL`
  means "no explanation generated yet"; the queue signal
  `nexus-worker`'s explanation-generation poll loop reads for the risk
  queue, exactly mirroring `decisionEvaluatedAt`'s role for Phase 5.
- `decision_assessments.explainedAt` (nullable timestamp, indexed) - same
  role, for the decision queue.

Seven new tables:

- **`explanations`** - `id, tenantId, subjectType, subjectId,
  riskAssessmentId (FK, nullable), decisionAssessmentId (FK, nullable),
  systemId, entityId (nullable), summary, narrativeExecutive,
  narrativeTechnical, narrativeOperator, narrativeAuditor,
  narrativeDeveloperSummary, reasoningChain (jsonb), evidenceLinks (jsonb),
  ruleMatches (jsonb), policyMatches (jsonb), visualGraphs (jsonb),
  confidence, evidenceCompleteness, contributingFactors (text[]),
  limitations (text[]), generatorVersion, createdAt, updatedAt`. Unique
  index on `(tenantId, subjectType, subjectId)`; indexes on `tenantId`,
  `systemId`, `entityId`, `subjectType`, `riskAssessmentId`,
  `decisionAssessmentId`, `createdAt`.
- **`reasoning_steps`** - `id, explanationId (FK), tenantId (FK),
  stepOrder, traceType, description, sourceId (nullable), occurredAt
  (nullable), detail (jsonb), createdAt`. Replaced wholesale on every
  fresh generation. Indexes on `explanationId`, `tenantId`, `traceType`,
  `stepOrder`.
- **`evidence_links`** - `id, explanationId (FK), tenantId (FK),
  reasoningStepId (FK, nullable, cascade), sourceType, sourceId,
  description, value (jsonb, nullable), capturedAt, createdAt`. Indexes
  on `explanationId`, `tenantId`, `reasoningStepId`, `sourceType`,
  `sourceId`.
- **`rule_matches`** - `id, explanationId (FK), tenantId (FK), ruleId
  (FK, nullable, set null on delete), ruleName, riskType, category,
  matched, conditionSummary, createdAt`. Indexes on `explanationId`,
  `tenantId`, `ruleId`.
- **`policy_matches`** - `id, explanationId (FK), tenantId (FK), policyId
  (FK, nullable, set null on delete), policyName, effect, matched,
  blocked, requiredApprovalRoles (text[]), createdAt`. Indexes on
  `explanationId`, `tenantId`, `policyId`.
- **`decision_traces`** - `id, explanationId (FK), tenantId (FK),
  decisionAssessmentId (FK), stepOrder, stepKind, description, createdAt`.
  A verbatim cross-link to `decision_assessments.reasoningTrace`, not a
  recomputation. Indexes on `explanationId`, `tenantId`,
  `decisionAssessmentId`.
- **`risk_traces`** - `id, explanationId (FK), tenantId (FK),
  riskAssessmentId (FK), stepOrder, stepKind, description, createdAt`. The
  same cross-link convention as `decision_traces`, for the risk side.
  Indexes on `explanationId`, `tenantId`, `riskAssessmentId`.

All FKs cascade on `explanationId`/owning assessment id except
`rule_matches.ruleId` and `policy_matches.policyId`, which set `NULL` on
delete (a match record should survive its referenced rule/policy being
removed later, the same convention `decision_simulations.decisionId`
already established in Phase 5).

Five new enums, all derived from the same const arrays
`@denarixx/explanation-models` exports (never duplicated):
`explanation_subject_type`, `reasoning_trace_type`,
`evidence_source_type`, `narrative_audience`, `visual_graph_type`.

### Known limitations (Phase 6)

- **The same staleness caveat Phase 5 carries forward unchanged**: a risk
  or decision assessment's *first* evaluation is always auto-queued for
  explanation; a subsequent re-evaluation of an already-explained
  assessment is not automatically re-queued (`explainedAt` is not
  re-cleared to `null` on re-evaluation). On-demand generation via
  `POST /api/v1/explain/risk|decision/:id` always produces a fresh report
  regardless.
- **Policy-to-approval attribution is aggregate, not per-policy** when
  more than one `require_approval` policy matched the same decision -
  `decision-engine` does not track which specific policy produced which
  specific approval slot, so `PolicyMatch.requiredApprovalRoles`
  attributes the decision's full `requiredApprovals` list to every
  matching `require_approval` policy collectively. Surfaced as a
  `limitations` entry on the report itself when this applies, not a
  silent gap.
- **No dedicated raw timeline/correlation change queue** - see this
  document's "Deviations" section above for the full reasoning; a
  timeline/correlation change that materially matters already surfaces as
  a risk or decision re-evaluation upstream of the explanation queue.
- **Visual graphs are structural, not laid out** - `graphs.ts` produces
  `{ nodes, edges }` data only; actual force-directed/tree positioning is
  left to whatever nexus-console (or another UI consumer) renders them
  with, consistent with this stage never formatting HTML/HTTP responses.

## Phase 7 status

Stage 7 (trust scoring) is now implemented - deterministic,
evidence-backed, and covering both risk assessments and decision
assessments, with no LLM or generative AI involved anywhere. Six new
packages, following the same single-purpose-package convention every
prior intelligence stage established:

- **trust-models** - the const-array + Zod pattern
  `explanation-models` established in Phase 6, applied to trust: two
  trust subject types, a five-level trust scale (`VERY_LOW` through
  `VERY_HIGH`), the five named trust dimensions
  (`evidence_quantity`/`source_reliability`/`agreement`/`freshness`/
  `conflict_penalty`), a five-type conflict taxonomy, weighted-scoring
  config (mirroring `risk-models`' `scoringConfig.ts`), and a static
  per-evidence-source-type reliability baseline table.
- **evidence-quality** - the "evidence quantity" dimension: a
  diminishing-returns count of the subject's own
  `ExplainabilityReport.evidenceLinks`, capped at the tenant's configured
  `minEvidenceForFullQuantity`. Also passes through
  `ExplainabilityReport.evidenceCompleteness` unchanged as
  `evidenceQualityScore` - contextual color, not itself one of the five
  weighted dimensions, per this document's "Readiness for Phase 7" note
  (superseded by this section) that the field already existed and never
  needed re-deriving.
- **source-reliability** - the "source reliability" dimension: the
  average static baseline reliability (from `trust-models`'
  `SOURCE_RELIABILITY_PROFILE`) of every distinct evidence source type
  cited. An assessment with no evidence has no basis for trust and scores
  0, the same convention `risk-scoring`'s `computeConfidence` established
  for empty evidence.
- **conflict-analysis** - the "agreement", "freshness", and
  "conflict_penalty" dimensions, plus five conflict/gap detectors, all
  pure re-projections of already-computed Phase 4-6 data (rule/policy
  `matched` booleans, evidence `capturedAt` timestamps,
  `ExplainabilityReport.limitations`) - nothing here is a new upstream
  signal. `conflict_penalty` is the one dimension the Phase 7 spec treats
  as a penalty rather than a positive signal, documented at its own point
  of computation.
- **trust-scoring** - the trust-side analogue of `risk-scoring`'s
  `computeRiskScore`: four factors contribute positively; the fifth
  (`conflict_penalty`) is credited as "full marks when there is no
  penalty, zero marks when maxed" so it always pulls the score down,
  never up. Normalizes by the sum of all five configured weights (not an
  assumed total of 1), producing a 0-1 score and a five-level rating via
  `scoreToTrustLevel` (highest level whose threshold the score meets, the
  same convention `scoreToRiskLevel` established).
- **trust-engine** - orchestration, mirroring `explainability-engine`'s
  structure one-to-one: `context.ts` gathers trust context entirely from
  a subject's own already-generated `ExplainabilityReport` (never
  re-queries `risk-engine`/`decision-engine` directly - the dependency
  this document previously described as "readiness" for this phase),
  `build.ts` is the pure assembly function, `persist.ts` transactionally
  upserts one `TrustAssessment` plus its `trust_factors`/`trust_conflicts`
  child rows and sets `trustedAt`, and `reads.ts`/`memory.ts`/`replay.ts`
  mirror the read/factory/replay layers.

The original single-package `trust-intelligence` stub (reserved in
Phase 1) is left untouched, the same deliberate-non-removal precedent
Phase 4/5/6 set for `risk-intelligence`/`decision-intelligence`/
`explainability`.

### Persistence and the upsert-by-pattern convention

`trust_assessments` is keyed one-active-row-per `(tenantId, subjectType,
subjectId)`, the same convention `explanations` uses, enforced by a DB
unique index. `factors`/`conflicts` are stored as jsonb columns on the
row itself (the fast-read source of truth) *and* as real rows in the two
child tables `trust_factors`/`trust_conflicts` (for per-item querying) -
exactly the same "jsonb column + mirroring child table" convention
`explanations`/`reasoning_steps`/`evidence_links` established. Both child
tables are replaced wholesale on every generation, the same
`decision_options`-derived "safe to replace wholesale each time"
convention every prior child-table stage uses.

### Determinism

Exactly Phase 4/5/6's rule: `trust-engine`'s `buildTrustAssessment` takes
`now` as an explicit, injected parameter rather than reading the real
clock internally, so the same gathered context evaluated with the same
`now` and the same tenant config always produces the same factors,
conflicts, score, level, and summary - verified directly by determinism
tests (`replayTrustAssessment` called twice against the same context,
asserted byte-identical) and what makes historical replay meaningful.

### Sequence: automatic generation (the common path)

```
explainability-engine        nexus-worker              trust-engine               Postgres
     |                          |                          |                          |
persist explanation------------------------------------------------------------------->|
     |  (trustedAt=NULL on risk_assessments / decision_assessments, once explainedAt is set)
     |                          |--poll: explainedAt IS NOT NULL AND trustedAt IS NULL, LIMIT batchSize (both queues)-->|
     |                          |<--pending, already-explained risk + decision assessments-|
     |                          |--resolve TenantContext (any active API key)-------------->|
     |                          |--generateTrustAssessmentFor{Risk,Decision}Assessment----->|
     |                          |                          |--gather context (explainability-engine's own read functions, never risk/decision-engine directly)-->|
     |                          |                          |--assess evidence quantity/quality (evidence-quality)          |
     |                          |                          |--assess source reliability (source-reliability)               |
     |                          |                          |--assess agreement/freshness/conflicts (conflict-analysis)     |
     |                          |                          |--combine into weighted score + level (trust-scoring)          |
     |                          |                          |--upsert trust_assessments, replace both child tables (one transaction)>|
     |                          |                          |--mark {risk,decision}_assessments.trustedAt = now------------->|
     |                          |<--TrustAssessment | null-|                          |
```

### Sequence: on-demand generation and reads (nexus-api)

```
Client                     nexus-api                     trust-engine               Postgres
  |                            |                            |                            |
  |--POST /api/v1/trust/risk/:riskAssessmentId-------------->|                            |
  |                            |--trustEngine.generateTrustAssessmentForRiskAssessment---->|
  |                            |                            |  (same path as above; 404 if no explanation exists yet)  |
  |                            |<--TrustAssessment | null---|                            |
  |<--200 data | 404 NOT_FOUND-|                            |                            |
  |                            |                            |                            |
  |--GET /api/v1/trust/:trustId/factors----------------------->|                            |
  |                            |--getTrustFactors(tenant, trustId)------------------------->|
  |                            |<--TrustFactor[] | null------|                            |
  |<--200 data | 404 NOT_FOUND-|                            |                            |
```

### Database schema (Phase 7 additions - migrations `0007`/`0008`)

Two columns on existing tables, exactly mirroring `explainedAt`'s role:

- `risk_assessments.trustedAt` (nullable timestamp, indexed) - `NULL`
  means "no trust assessment generated yet"; the queue signal
  `nexus-worker`'s trust-generation poll loop reads for the risk queue.
- `decision_assessments.trustedAt` (nullable timestamp, indexed) - same
  role, for the decision queue.

Three new tables:

- **`trust_assessments`** - `id, tenantId (FK), subjectType, subjectId,
  riskAssessmentId (FK, nullable), decisionAssessmentId (FK, nullable),
  systemId, entityId, trustScore, trustLevel, factors (jsonb), conflicts
  (jsonb), evidenceQuantity, evidenceQualityScore,
  sourceReliabilityScore, agreementScore, freshnessScore,
  conflictPenalty, summary, limitations (text[]), generatorVersion,
  createdAt, updatedAt`.
- **`trust_factors`** - `id, trustAssessmentId (FK), tenantId (FK),
  dimension, rawValue (jsonb), normalized, weight, contribution,
  rationale, createdAt`. Replaced wholesale on every fresh generation.
- **`trust_conflicts`** - `id, trustAssessmentId (FK), tenantId (FK),
  type, severity, description, sourceIds (text[]), detectedAt,
  createdAt`. Replaced wholesale on every fresh generation.

All FKs cascade on `trustAssessmentId`/`tenantId`. Five new enums, all
derived from the same const arrays `@denarixx/trust-models` exports
(never duplicated): `trust_subject_type`, `trust_level`,
`trust_dimension`, `trust_conflict_type`, `trust_conflict_severity`.

### Known limitations (Phase 7)

- **The same staleness caveat every prior phase carries forward
  unchanged**: a risk or decision assessment's *first* explanation always
  queues it for trust generation; a subsequent re-explanation of an
  already-trusted assessment is not automatically re-queued (`trustedAt`
  is not re-cleared to `null` on re-explanation). On-demand generation
  via `POST /api/v1/trust/risk|decision/:id` always produces a fresh
  assessment regardless.
- **Trust generation strictly depends on an explanation already
  existing** - a stricter ordering constraint than any earlier stage
  enforces. A risk or decision assessment with no explanation yet returns
  404 from the on-demand route and is left out of the polling queue
  entirely, rather than falling back to a partial computation from raw
  risk/decision data.
- **No per-tenant trust weight/threshold overrides yet** - `trust-engine`
  uses `DEFAULT_TRUST_TENANT_CONFIG` for every tenant, the same
  "no persisted per-tenant override table yet" state `risk-engine` itself
  is still in for its own scoring weights (only per-rule weight
  overrides exist there).
- **This is the last unimplemented pipeline stage** - with Phase 7
  complete, every intelligence-pipeline stage 5-9 named in
  `intelligence-pipeline.md` now has real, implemented logic. Only
  Console wiring (stage 11's UI half) and the Software Operations demo
  remain from this document's originally-scoped roadmap.
