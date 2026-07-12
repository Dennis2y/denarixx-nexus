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
   generalized stages remain future phases - see
   `intelligence-pipeline.md`'s Phase 5 status for exactly which slice of
   each Decision Intelligence already covers.
6. **Console** - all eight required pages wired to live API data.
7. **Software Operations demo** - five scenarios, simulator, seed data.
8. **Final quality review** - build/lint/typecheck/test pass, security pass,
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
- No paid external APIs. An optional LLM-summary provider interface may
  exist for Explainability, but the system must work with it unset.
- No regulatory compliance claims of any kind.
