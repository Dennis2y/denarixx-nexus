# Roadmap

## This implementation's scope

This first version builds the reusable NEXUS core plus one demonstration
edition, Software Operations. It is a decision-support and demonstration
platform - it is **not** an autonomous controller, and it is **not**
certified, validated, or represented as suitable for aviation, medical,
automotive, or other safety-critical production use.

## Execution phases

1. **Foundation** - monorepo, package boundaries, config, tooling.
2. **Event platform** - event schema, database schema/migrations, Event
   Gateway, Operational Memory.
3. **Incidents** *(executed before phase 4, reordered from the plan
   below)* - correlation and timeline reconstruction, live event bus,
   replay, metrics.
4. **Intelligence: Risk** *(executed as phase 4)* - Risk Intelligence
   Engine (deterministic rule evaluation, weighted scoring, evidence,
   explanation), background evaluation worker. Decision, Trust, and
   Explainability as their own generalized stages remain future phases -
   see `intelligence-pipeline.md`'s Phase 4 status for exactly which slice
   of each Risk Intelligence already covers.
5. **Intelligence: Decision** *(executed as phase 5, reordered ahead of
   Console per the same "intelligence layers before UI wiring" pattern
   phase 3/4 already established)* - Decision Intelligence Engine
   (deterministic option generation, policy evaluation, ranking,
   trade-off analysis, simulation, human approval workflow), background
   decision-evaluation worker. Trust and Explainability as their own
   generalized stages remained future phases at this point - see
   `intelligence-pipeline.md`'s Phase 5 status for exactly which slice of
   each Decision Intelligence already covers.
6. **Intelligence: Explainability** *(executed as phase 6, same
   reordering rationale as phase 5)* - Explainability Engine
   (deterministic, evidence-backed evidence citation, six-type reasoning
   chains, five-audience narrative generation, five-type visual reasoning
   graphs), background explanation-generation worker, covering both risk
   assessments and decision assessments. Trust as its own generalized
   stage remains a future phase - see `intelligence-pipeline.md`'s Phase 6
   status for exactly which slice of stage 8 (explanation generation) is
   now covered and what stage 7 (trust scoring) still needs.
7. **Intelligence: Trust & Confidence** *(executed as phase 7, same
   reordering rationale as phase 5/6)* - Trust & Confidence Engine
   (deterministic evidence-quantity, source-reliability, agreement,
   freshness, and conflict/gap scoring, combined into a documented
   weighted trust score and five-level trust rating), background
   trust-assessment-generation worker, covering both risk assessments and
   decision assessments - see `intelligence-pipeline.md`'s Phase 7 status
   for the full design. This closes out every stage of the intelligence
   pipeline named in that document.
8. **Console** - all eight required pages wired to live API data.
9. **Software Operations demo** - five scenarios, simulator, seed data.
10. **Final quality review** - build/lint/typecheck/test pass, security pass,
    documentation pass, honest completion report.

## Future integration paths (not implemented in this version)

These are documented so future editions know where they plug in - none of
this is scaffolded or stubbed as code yet, on purpose, to keep this version
focused:

- **Denarixx Aura & Terra** - would connect as `edition: "aura-terra"`
  producers, likely emitting assistive-device telemetry (battery,
  connectivity, fall/anomaly detection signals) as `NexusEvidence` of type
  `sensor`. Risk rules specific to assistive-device operation would live in
  a future `editions/aura-terra` package, reusing the same core pipeline.
- **Denarixx AERIS** - aviation-adjacent telemetry. Given the safety
  stakes, this integration would need its own review of evidence
  reliability scoring and an explicit non-autonomy disclaimer surfaced in
  the console before any AERIS data is real (not just demo).
- **Denarixx Vision AI** - would submit `NexusEvidence` of type `metric`/
  `document` (e.g. detection confidence, frame references) alongside
  `sensor` evidence from camera systems.
- **Denarixx Africa AI** - likely spans multiple event types across
  infrastructure/logistics/health contexts; probably the first edition to
  stress-test whether `payload`/`tags` are generic enough as-is, or whether
  the schema needs an additive (never breaking) extension.
- **Future manufacturing, logistics, healthcare, robotics, energy, and
  smart-city editions** - same pattern as above: new `edition` value, new
  `eventType` vocabulary, edition-specific risk rules and demo scenarios,
  zero forking of core intelligence packages.

## What this version deliberately does not include

- No machine-learning risk models - Risk Intelligence is deterministic and
  rule-based, and is documented as such.
- No Kafka, Redis, Kubernetes, or microservices - a modular monolith is
  simpler to run, debug, and hand off at this stage.
- No paid external APIs, and no LLM or generative-AI involvement of any
  kind in Explainability (Phase 6) - every narrative is a fixed,
  deterministic template filled with already-computed data, by design,
  not merely "must work with a model unset".
- No regulatory compliance claims of any kind.
