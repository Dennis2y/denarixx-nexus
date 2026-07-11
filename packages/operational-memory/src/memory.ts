import type { NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import type { NexusEventInput } from "@denarixx/event-schema";
import { resolveApiKey } from "./apiKeys.js";
import { ingestEvent, ingestEventBatch } from "./ingestion.js";
import { getEventById, listEvents } from "./queries.js";
import { recordValidationFailure } from "./validationFailures.js";
import type { IngestEventResult, ListEventsParams, RecordValidationFailureInput, StoredEvent } from "./types.js";

/**
 * The single entry point nexus-api (and nexus-worker, later) uses to reach
 * Operational Memory. Bundling the functions behind one factory keeps every
 * call site holding one `db` reference instead of threading it through
 * every import individually.
 */
export function createOperationalMemory(db: NexusDb) {
  return {
    resolveApiKey: (rawKey: string) => resolveApiKey(db, rawKey),
    ingestEvent: (tenant: TenantContext, input: NexusEventInput, options?: { requestId?: string; idempotencyKey?: string }) =>
      ingestEvent(db, tenant, input, options),
    ingestEventBatch: (tenant: TenantContext, inputs: NexusEventInput[], options?: { requestId?: string }) =>
      ingestEventBatch(db, tenant, inputs, options),
    getEventById: (tenant: TenantContext, eventId: string) => getEventById(db, tenant, eventId),
    listEvents: (tenant: TenantContext, params: ListEventsParams) => listEvents(db, tenant, params),
    recordValidationFailure: (input: RecordValidationFailureInput) => recordValidationFailure(db, input)
  };
}

export type OperationalMemory = ReturnType<typeof createOperationalMemory>;
export type { IngestEventResult, ListEventsParams, StoredEvent };
