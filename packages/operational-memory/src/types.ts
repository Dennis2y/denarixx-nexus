import type { NexusSeverity, NexusEvidence } from "@denarixx/event-schema";
import type { PaginationParams, PaginatedResult } from "@denarixx/shared-types";

/**
 * The fully-materialized, stored event shape returned by read APIs.
 *
 * `eventId` (the producer-supplied UUID) is the sole public identifier -
 * there is no separate "internal id" exposed over the API. Internally,
 * operational-memory still uses the database's own uuid primary key for
 * joins (evidence -> event), but that value never leaves this package.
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
  tags: string[];
  createdAt: string;
  evidence: NexusEvidence[];
}

export interface IngestEventResult {
  event: StoredEvent;
  /** true if this eventId had already been ingested for this tenant (idempotent replay). */
  idempotent: boolean;
}

export interface EventListFilters {
  systemId?: string;
  severity?: NexusSeverity;
  source?: string;
  eventType?: string;
  correlationId?: string;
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
