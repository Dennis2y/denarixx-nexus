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

5. **Risk analysis** (Phase 3, `risk-intelligence`) - deterministic,
   rule-based detection (threshold breaches, repeated events, missing data,
   conflicting evidence, frequency anomalies). Produces zero or more
   `RiskAssessment` records with a documented, reproducible score formula.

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

9. **Incident correlation** (Phase 4, `incident-intelligence`) - related
   events (by correlation ID, system, event type, temporal proximity,
   shared evidence, tags, deployment linkage) are grouped into an
   `Incident` with an automatically reconstructed timeline.

10. **Audit logging** (Phase 2, `operational-memory`) - every state
    transition (recommendation accepted/rejected/completed, incident status
    change) is written to `audit_logs` with who/what/when/why.

11. **Live dashboard update** (Phase 2/5, SSE from `nexus-api` to
    `nexus-console`) - processed events and any new risk/recommendation/
    incident data are pushed to connected console clients.

## Design rule

No stage hides a conclusion inside prose only. Every stage's output is a
typed record with explicit fields (`detectedSignals`, `missingSignals`,
`conflictingSignals`, etc.) so the console can render it directly and a
human can trace exactly why NEXUS concluded what it did.

## Phase 1 status

The pipeline above is documented and the package boundaries that will house
each stage exist (see `architecture.md`). No stage's real logic is
implemented yet - that begins in Phase 2 (stages 1-4, 10 partially, 11) and
continues through Phase 3 (stages 5-8) and Phase 4 (stage 9).
