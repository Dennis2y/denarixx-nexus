import type { NexusSeverity, NexusEvidence } from "@denarixx/event-schema";
import type { PaginationParams, PaginatedResult } from "@denarixx/shared-types";

/**
 * The fully-materialized, stored event shape returned by read APIs.
 *
 * `eventId` (the producer-supplied UUID) is the sole public identifier -
 * there is no separate "internal id" exposed over the API. Internally,
 * operational-memory still uses the database's own uuid primary key for
 * joins (evidence -> event, correlation_group_events -> event), but that
 * value never leaves this package via `StoredEvent` - see `EventRecord`
 * below for the internal-use variant that does carry it.
 */
export interface StoredEvent {
  eventId: string;
  tenantId: string;
  systemId: string;
  source: string;
  edition: string;
  eventType: string;
  occurredAt: string;
  receivedAt: string;
  severity: NexusSeverity;
  title: string;
  description: string;
  payload: Record<string, unknown>;
  correlationId: string | null;
  parentEventId: string | null;
  entityId: string | null;
  deviceId: string | null;
  sessionId: string | null;
  traceId: string | null;
  requestId: string | null;
  tags: string[];
  createdAt: string;
  evidence: NexusEvidence[];
}

/**
 * Internal-use-only variant of StoredEvent that also carries the
 * database's own uuid primary key (`id`). Used by
 * @denarixx/incident-intelligence to build correlation_group_events rows
 * (which FK to `events.id`, not the producer's `eventId`) - never
 * serialized directly as an HTTP response body.
 */
export interface EventRecord extends StoredEvent {
  id: string;
}

export interface IngestEventResult {
  event: StoredEvent;
  /** Database primary key of the stored/existing row - for internal pipeline use (correlation), not part of the public event shape. */
  internalId: string;
  /** true if this eventId had already been ingested for this tenant (idempotent replay). */
  idempotent: boolean;
}

export interface EventListFilters {
  systemId?: string;
  severity?: NexusSeverity;
  source?: string;
  eventType?: string;
  correlationId?: string;
  entityId?: string;
  correlationGroupId?: string;
  occurredFrom?: string;
  occurredTo?: string;
}

export type ListEventsParams = EventListFilters & PaginationParams;

export type EventListResult = PaginatedResult<StoredEvent>;

export interface RecordValidationFailureInput {
  tenantId?: string;
  apiKeyId?: string;
  rawPayload: unknown;
  issues: unknown;
  requestId?: string;
}

/** Correlation keys a candidate-matching query can key off of. */
export interface CorrelationKeyValues {
  systemId?: string;
  entityId?: string;
  deviceId?: string;
  sessionId?: string;
  traceId?: string;
  requestId?: string;
  correlationId?: string;
}

export interface FindCorrelationCandidatesParams extends CorrelationKeyValues {
  occurredAt: string;
  windowMinutes: number;
  excludeEventId?: string;
}

export interface TimelineParams {
  /** Restrict to these internal event ids (e.g. a correlation group's members). Mutually exclusive with systemId. */
  eventIds?: string[];
  systemId?: string;
  around?: string;
  before?: string;
  after?: string;
  windowMinutes?: number;
  page: number;
  pageSize: number;
}

export type TimelineResult = PaginatedResult<StoredEvent>;
