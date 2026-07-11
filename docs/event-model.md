# Event Model

Every current and future Denarixx product (Aura & Terra, AERIS, Vision AI,
Africa AI, and later manufacturing/logistics/healthcare/robotics/energy/
smart-city editions) connects to NEXUS through exactly one contract: the
`NexusEvent`. This is deliberate - the reusability of the platform depends
entirely on this contract staying stable and generic enough that no product
needs a bespoke ingestion path.

> Implemented in `@denarixx/event-schema` (Phase 2), using Zod. The
> `nexusEventInputSchema` (what a producer submits) omits `receivedAt`,
> which the gateway assigns from its own clock - see below.

## NexusEvent

```ts
export type NexusSeverity = "info" | "low" | "medium" | "high" | "critical";

export interface NexusEvidence {
  id: string;
  type:
    | "log"
    | "metric"
    | "sensor"
    | "document"
    | "code_change"
    | "human_report"
    | "external_reference";
  source: string;
  summary: string;
  value?: unknown;
  timestamp: string;
  reliabilityScore: number; // 0-1
  metadata?: Record<string, unknown>;
}

export interface NexusEvent {
  eventId: string;
  tenantId: string;
  systemId: string;
  source: string;
  edition: string;
  eventType: string;
  occurredAt: string; // ISO 8601, when the real-world thing happened
  receivedAt: string; // ISO 8601, when NEXUS ingested it
  severity: NexusSeverity;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  evidence: NexusEvidence[];
  correlationId?: string;
  parentEventId?: string;
  tags: string[];
}
```

## Why this shape

- **`tenantId` is mandatory on every event.** Tenant isolation is enforced at
  the schema level, not bolted on later in a query filter that's easy to
  forget.
- **`edition` is a string, not an enum.** New editions (and new Denarixx
  products) must be addable without a schema migration across the whole
  platform.
- **`payload` is a flexible JSON bag; everything NEXUS needs to search,
  filter, or join on is a first-class field.** This is also enforced in the
  database layer (Phase 2): `payload` is a JSONB column, but severity,
  systemId, eventType, correlationId etc. are real indexed columns.
- **`evidence` is inline on submission but each item gets a durable
  `id`.** Evidence is what every later risk/trust/explanation conclusion
  points back to - it must be citable, not just descriptive text.
- **`occurredAt` vs `receivedAt`** are kept distinct so incident
  reconstruction (Phase 4) can order by real-world timing even when events
  arrive out of order or late.
- **`correlationId` / `parentEventId`** give producers an optional way to
  pre-declare relatedness; Incident Intelligence (Phase 4) does not *rely*
  on producers setting these correctly - it also correlates independently
  from systemId, eventType, temporal proximity, shared evidence, and tags.

## Validation and rejection

Malformed events are never allowed into the main event pipeline. On schema
validation failure (Phase 2):

1. The raw payload and the Zod issue list are written to
   `validation_failures` (with `tenantId` when it could be determined) for
   audit purposes.
2. The API responds with a `400` and an `ApiError` body - `VALIDATION_ERROR`
   - listing every failed field, not just the first one.
3. Nothing is written to `events`, `evidence`, or triggers any intelligence
   stage.

## How a new Denarixx product connects

1. Register a system (and, if new, a tenant) via the systems API.
2. Obtain a development API key (see `api.md`) scoped to that tenant.
3. Post `NexusEvent`s matching the schema above, with `edition` set to the
   product's own identifier (e.g. `"aeris"`, `"vision-ai"`).
4. NEXUS core - Operational Memory, Risk Intelligence, Decision
   Intelligence, Trust Intelligence, Explainability, Incident Intelligence
   - runs identically regardless of edition. Editions may add their own
   `eventType` vocabularies and demo generators, but never their own copy of
   the pipeline.
