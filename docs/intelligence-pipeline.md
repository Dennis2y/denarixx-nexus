# Intelligence Pipeline

Every event that reaches NEXUS goes through the same fixed sequence of
stages. Every stage returns structured data - no stage is allowed to bury
its reasoning inside an unstructured string that only a human can parse.

```
Event received
→ authentication and tenant validation
→ schema validation
→ normalization
→ operational memory storage
→ risk analysis
→ decision recommendation
→ trust scoring
→ explanation generation
→ incident correlation
→ audit logging
→ live dashboard update
```

## Stage by stage

1. **Authentication and tenant validation** (Phase 2, `nexus-api`) - the
   development API-key mechanism resolves an API key to a `TenantContext`
   (`tenantId`, `apiKeyId`, `edition`). Everything downstream operates on
   this context, never on a raw string the caller supplied.

2. **Schema validation** (Phase 2, `event-schema`) - the raw request body is
   parsed against the `NexusEvent` Zod schema. Failures are diverted to
   `validation_failures` and never reach later stages.

3. **Normalization** (Phase 2, `event-schema`/`operational-memory`) -
   timestamps are coerced to a canonical format, tags are deduplicated and
   lower-cased, and evidence items receive durable IDs if the producer
   didn't supply them.

4. **Operational memory storage** (Phase 2, `operational-memory`) - the
   event and its evidence are persisted relationally (see `api.md` and the
   database schema). This is the point of no return: after this stage, the
   event is queryable even if every later stage fails.

5. **Risk analysis** (Phase 4, `risk-models`/`risk-rules`/`risk-scoring`/
   `risk-explanations`/`risk-engine`) - deterministic, rule-based detection
   (threshold breaches, sensor disagreement, repeated/correlated events,
   configurable AND/OR/NOT condition trees). Produces zero or more
   `RiskAssessment` records with a documented, reproducible 9-factor
   weighted score formula, full evidence citations, and a structured
   reasoning trace. See `architecture.md`'s "Phase 4 status" for the full
   design.

6. **Decision recommendation** (Phase 3, `decision-intelligence`) - turns
   each risk assessment into one or more concrete, ranked
   `NexusRecommendation`s. Vague recommendations ("investigate the issue")
   are rejected by design - see the module's own validation rules.

7. **Trust scoring** (Phase 3, `trust-intelligence`) - every risk assessment
   and recommendation receives a `TrustAssessment` reflecting evidence
   quantity, source reliability, agreement, freshness, and known
   conflicts/gaps. Trust is never presented as certainty.

8. **Explanation generation** (Phase 3, `explainability`) - produces a
   structured record answering the eight required questions (what was
   detected, why, supporting/conflicting evidence, missing information,
   inaction consequence, ranking rationale, trust derivation). Works fully
   without any LLM; an optional provider interface may later add natural-
   language summarization on top, never as a replacement.

9. **Incident correlation** (Phase 3, `incident-intelligence`) - events
   sharing at least one correlation key (`systemId`, `entityId`,
   `deviceId`, `sessionId`, `traceId`, `requestId`, `correlationId`) within
   a time window are grouped into a correlation group, with a
   deterministically reconstructed timeline and event graph
   (event → evidence → related events → correlation group → timeline
   window). This stage is purely structural grouping - it assigns no risk
   score, no recommendation, and no severity judgment of its own; those
   remain later, still-unimplemented stages (5-8 below).

10. **Audit logging** (Phase 2, `operational-memory`) - every state
    transition (recommendation accepted/rejected/completed, incident status
    change) is written to `audit_logs` with who/what/when/why.

11. **Live dashboard update** (Phase 3 infrastructure, Phase 5 console
    wiring) - `nexus-api` now has a real live event bus (SSE at
    `GET /api/v1/stream`, WebSocket at `GET /ws/events`, both backed by an
    in-process broadcaster with reconnect replay and backpressure
    protection - see `architecture.md`) that pushes every ingested event,
    tagged with its correlation outcome once available. `nexus-console`
    does not yet consume it - wiring the dashboard UI itself is still
    Phase 5.

## Design rule

No stage hides a conclusion inside prose only. Every stage's output is a
typed record with explicit fields (`detectedSignals`, `missingSignals`,
`conflictingSignals`, etc.) so the console can render it directly and a
human can trace exactly why NEXUS concluded what it did.

## Phase 1 status

The pipeline above is documented and the package boundaries that will house
each stage exist (see `architecture.md`). No stage's real logic is
implemented yet.

## Phase 3 status

Stage 9 (incident correlation) and the transport half of stage 11 (live
dashboard update) are now implemented, ahead of the sequencing in the
paragraph above - the user's Phase 3 instructions explicitly scoped
streaming and correlation infrastructure into this phase, deliberately
*before* stages 5-8 (risk/decision/trust/explainability), which remain
unimplemented. No stage in this phase produces a score, a recommendation,
or a natural-language judgment of any kind - correlation is deterministic
key-and-time-window matching only, and the live bus only carries already-
persisted, already-correlated data. Stages 5-8 were unchanged from Phase
1's status at the end of Phase 3: documented, package boundaries exist, no
real logic yet. Stage 5 gained real logic in Phase 4 (see below); stages
6-8 remain in that Phase 1 state.

## Phase 4 status

Stage 5 (risk analysis) is now implemented - deterministic, rule-based,
evidence-backed, with no LLM or generative AI involved anywhere (see
`architecture.md`'s "Phase 4 status" for the full rule engine, scoring
formula, evidence model, and explanation model design). Every
`RiskAssessment` also carries a `recommendation` string and a `confidence`
score, which cover a **risk-scoped slice** of what stages 6 and 7 will
eventually generalize:

- **Stage 6 (decision recommendation)** as originally scoped is a
  *ranked, cross-risk* set of `NexusRecommendation`s with its own
  accept/reject/complete lifecycle (see `api.md`'s "Planned for later
  phases"). Phase 4's `recommendation` field is a single deterministic
  template string scoped to *one* risk assessment's level - useful on its
  own, but not the generalized, rankable, stateful entity stage 6
  describes. `decision-intelligence` remains unimplemented.
- **Stage 7 (trust scoring)** as originally scoped is a standalone
  `TrustAssessment` (evidence quantity, source reliability, agreement,
  freshness, conflicts) attachable to *any* risk assessment or
  recommendation. Phase 4's `confidence` field is its nearest analogue -
  computed from evidence quantity and quality, independent of the risk
  score itself - but it is a property of the risk assessment, not a
  separate, reusable trust-scoring stage. `trust-intelligence` remains
  unimplemented.
- **Stage 8 (explanation generation)** as originally scoped answers eight
  specific questions as its own structured record, independent of risk.
  Phase 4's `reasoningTrace`/`summary` cover the risk-specific subset of
  those questions (why, which evidence, which rule, which events, which
  correlations) but not the full generic explainability contract (missing
  information, inaction consequence, ranking rationale across multiple
  candidates). `explainability` remains unimplemented.

Stage 9 (incident correlation, Phase 3) and stage 5 (risk analysis, Phase
4) now compose cleanly: risk evaluation reads a triggering event's
correlation group (via `incident-intelligence`) as part of its context,
and `correlationSize`/`fieldVariance`-across-group-members are two of
Phase 4's own scoring/rule inputs - correlation informs risk, but risk
adds no fields back onto a correlation group itself.

## Phase 5 status

Stage 6 (decision recommendation) is now substantially implemented -
deterministic, policy-driven, ranked, and explainable, with no LLM or
generative AI involved anywhere (see `architecture.md`'s "Phase 5 status"
for the full option-generation, policy, ranking, and persistence design).
This is a much larger slice of stage 6's original scope than Phase 4's
single `recommendation` string was:

- Every `DecisionAssessment` now carries a genuinely **ranked, multi-option**
  set (`recommendedAction` + `alternativeActions`, always >= 2 candidates
  considered), a full `tradeOffAnalysis` across every option, and an
  accept/reject/complete-style lifecycle (`decisionStatus`:
  `proposed` -> `pending_approval` -> `approved`/`rejected` -> `executed`,
  with `decision_history` as its append-only audit trail) - exactly the
  "ranked set with a lifecycle" shape stage 6 originally described.
- One deliberate scoping boundary remains: Phase 5's ranking and option
  generation are still **per-risk-assessment**, not cross-risk. There is
  no single view that ranks *every* open decision across a tenant's whole
  system estate against each other (`GET /api/v1/decision` filters and
  paginates, but does not itself rank across risk assessments) - that
  kind of portfolio-level prioritization is natural Phase 6+ work, not
  implemented here.
- `decision-intelligence` (the original single-package stub) is
  superseded by the five real packages listed in `architecture.md`'s
  "Phase 5 status" for actual decision logic; the stub package itself is
  left untouched (still exports only `PACKAGE_NAME` plus a passing test),
  exactly the same deliberate-non-removal precedent Phase 4 set for
  `risk-intelligence`.

Stages 7 (trust scoring) and 8 (explanation generation) are unchanged from
Phase 4's status - `trust-intelligence` and `explainability` remain
unimplemented stub packages. Decision Intelligence's own `confidence`
field (combining the source risk assessment's confidence with each
candidate's profile-table confidence) is Decision's nearest analogue to
stage 7, the same relationship Phase 4's own `confidence` field had to
stage 7 - a property of the decision, not yet a standalone, reusable
trust-scoring stage. Decision's `reasoningTrace` similarly covers a
decision-scoped subset of stage 8's eight required questions (what was
decided, why, which options were considered, which evidence/policies
mattered) but not the full generic explainability contract.

Stage 9 (incident correlation, Phase 3), stage 5 (risk analysis, Phase 4),
and stage 6 (decision recommendation, Phase 5) now compose cleanly end to
end: correlation informs risk scoring, and risk assessments are the sole
input Decision Intelligence consumes (`decision-engine` depends on
`risk-engine` for reads, never the reverse) - a decision is never
generated from raw events or correlation groups directly, only from an
already-completed, already-scored risk assessment.

## Phase 6 status

Stage 8 (explanation generation) is now substantially implemented -
deterministic, evidence-backed, and covering both risk assessments and
decision assessments, with no LLM or generative AI involved anywhere (see
`architecture.md`'s "Phase 6 status" for the full evidence/reasoning/
narrative/graph design). This is a much larger slice of stage 8's
original scope than Phase 4/5's `reasoningTrace`/`summary` fields were:

- Every `ExplainabilityReport` now answers most of stage 8's eight
  required questions as its own structured, independent record: what was
  detected/decided (`summary`, `reasoningChain`), why (`reasoningChain`,
  `ruleMatches`, `policyMatches`), supporting evidence
  (`evidenceLinks`, cross-checked by `validateEvidenceGrounding` so every
  citation resolves to something real), missing information
  (`limitations`), and ranking rationale for decisions
  (`reasoningChain`'s `decision`-type step, sourced from
  `decision_assessments.reasoningTrace`'s `option_ranked` detail). Two of
  the eight are only partially covered: "inaction consequence" is not a
  distinct field (the closest analogue is a risk's own `recommendation`
  text, cited as evidence but not separately modeled), and "trust
  derivation" cannot yet be answered in full since stage 7 (trust scoring)
  remains unimplemented - `confidence`/`evidenceCompleteness` are
  Explainability's own nearest analogues, not a reusable trust score.
- `explainability` (the original single-package stub reserved in Phase 1)
  is superseded by the five real packages listed in `architecture.md`'s
  "Phase 6 status" for actual explanation logic; the stub package itself
  is left untouched (still exports only `PACKAGE_NAME` plus a passing
  test), exactly the same deliberate-non-removal precedent Phase 4/5 set
  for `risk-intelligence`/`decision-intelligence`.
- One deliberate scoping boundary remains: explanations are still
  generated **per risk assessment or per decision assessment**, not as a
  portfolio-level or cross-subject explanation. There is no single report
  explaining "why did the system behave this way across every open risk
  this week" - that kind of aggregate/trend explanation is natural
  Phase 7+ work, not implemented here.

Stage 7 (trust scoring) is unchanged from Phase 5's status -
`trust-intelligence` remains an unimplemented stub package. Every field
Phase 7 will need is already available to depend on:
`ExplainabilityReport.confidence`, `.evidenceCompleteness`, and
`.limitations` for a risk or decision assessment are already real,
queryable fields today (see `architecture.md`'s "Readiness for Phase 7").

Stage 9 (incident correlation, Phase 3), stage 5 (risk analysis, Phase 4),
stage 6 (decision recommendation, Phase 5), and stage 8 (explanation
generation, Phase 6) now compose cleanly end to end: correlation informs
risk scoring, risk assessments are the sole input Decision Intelligence
consumes, and both risk and decision assessments are the sole input the
Explainability Engine consumes (`explainability-engine` depends on
`risk-engine`/`decision-engine`/`incident-intelligence`/
`operational-memory` for reads, never the reverse) - an explanation is
never generated from raw events directly, only from an already-completed
risk or decision assessment.

## Phase 7 status

Stage 7 (trust scoring) is now implemented - deterministic, evidence-
backed, and covering both risk assessments and decision assessments, with
no LLM or generative AI involved anywhere (see `architecture.md`'s "Phase
7 status" for the full dimension/scoring/persistence design). Every
`TrustAssessment` answers exactly the five dimensions the pipeline
description above names for this stage:

- **Evidence quantity** - `@denarixx/evidence-quality`'s diminishing-
  returns count of the subject's own `ExplainabilityReport.evidenceLinks`.
- **Source reliability** - `@denarixx/source-reliability`'s average
  static baseline reliability across every distinct evidence source type
  cited.
- **Agreement** - `@denarixx/conflict-analysis`'s measure of how much the
  subject's own rule/policy evaluations agree with each other.
- **Freshness** - `@denarixx/conflict-analysis`'s average decayed
  freshness of every cited evidence link.
- **Conflicts/gaps** - `@denarixx/conflict-analysis`'s five-type detector
  (evidence contradictions, missing evidence, stale evidence, source
  disagreement, unresolved limitations), each severity-weighted into a
  `conflict_penalty` dimension that `@denarixx/trust-scoring` subtracts
  from, rather than adds to, the overall score - the one dimension this
  stage treats as a penalty, documented at its own point of computation.

Per `architecture.md`'s "Readiness for Phase 7" note, `trust-engine`
depends entirely on `explainability-engine`'s own read functions (never
on `risk-engine`/`decision-engine` directly) - a `TrustAssessment` is
never generated from raw events, a risk assessment, or a decision
assessment directly, only from an already-generated `ExplainabilityReport`
for that subject. This is a stricter ordering constraint than any earlier
stage enforces: generating trust for a subject with no explanation yet
returns null (API) / is left out of the polling queue (worker) rather
than falling back to a partial computation.

`trust-intelligence` (the original single-package stub reserved in
Phase 1) is superseded by the six real packages listed in
`architecture.md`'s "Phase 7 status" for actual trust logic; the stub
package itself is left untouched (still exports only `PACKAGE_NAME` plus
a passing test), exactly the same deliberate-non-removal precedent
Phase 4/5/6 set for `risk-intelligence`/`decision-intelligence`/
`explainability`.

Stage 9 (incident correlation, Phase 3), stage 5 (risk analysis, Phase 4),
stage 6 (decision recommendation, Phase 5), stage 8 (explanation
generation, Phase 6), and stage 7 (trust scoring, Phase 7) now compose
cleanly end to end: `trust-engine` depends on `explainability-engine` for
reads, never the reverse - a trust assessment is the last stage in the
chain, not an input any other stage consumes. With Phase 7 complete,
every intelligence-pipeline stage this document names (5 through 9) now
has real, implemented logic; only stages 10-11 (audit logging, live
dashboard update) remain from earlier phases' infrastructure work, and
stage 11's console wiring specifically remains future (Console) phase
work as already noted above.
