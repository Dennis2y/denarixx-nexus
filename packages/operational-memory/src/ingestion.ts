import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { NexusEventInput } from "@denarixx/event-schema";
import type { TenantContext } from "@denarixx/shared-types";
import { toStoredEvent } from "./mappers.js";
import type { IngestEventResult } from "./types.js";

/** Postgres SQLSTATE for a unique_violation - used to detect a same-eventId race. */
const UNIQUE_VIOLATION = "23505";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === UNIQUE_VIOLATION;
}

async function findExistingEvent(
  db: NexusDb,
  tenantId: string,
  eventId: string
): Promise<{ event: ReturnType<typeof toStoredEvent>; internalId: string } | null> {
  const [existing] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.tenantId, tenantId), eq(schema.events.eventId, eventId)))
    .limit(1);
  if (!existing) return null;
  const evidenceRows = await db.select().from(schema.evidence).where(eq(schema.evidence.eventId, existing.id));
  return { event: toStoredEvent(existing, evidenceRows), internalId: existing.id };
}

async function insertEventWithinTransaction(
  tx: NexusDb,
  tenant: TenantContext,
  input: NexusEventInput,
  receivedAt: Date,
  requestId: string | undefined,
  idempotencyKey: string | undefined
) {
  const [system] = await tx
    .insert(schema.systems)
    .values({ tenantId: tenant.tenantId, systemKey: input.systemId, edition: input.edition })
    .onConflictDoUpdate({
      target: [schema.systems.tenantId, schema.systems.systemKey],
      set: { lastSeenAt: receivedAt }
    })
    .returning();

  const [eventRow] = await tx
    .insert(schema.events)
    .values({
      tenantId: tenant.tenantId,
      systemRecordId: system!.id,
      eventId: input.eventId,
      systemId: input.systemId,
      source: input.source,
      edition: input.edition,
      eventType: input.eventType,
      occurredAt: new Date(input.occurredAt),
      receivedAt,
      severity: input.severity,
      title: input.title,
      description: input.description,
      payload: input.payload,
      correlationId: input.correlationId ?? null,
      parentEventId: input.parentEventId ?? null,
      entityId: input.entityId ?? null,
      deviceId: input.deviceId ?? null,
      sessionId: input.sessionId ?? null,
      traceId: input.traceId ?? null,
      requestId: input.requestId ?? null,
      tags: input.tags,
      idempotencyKey: idempotencyKey ?? null
    })
    .returning();

  const evidenceRows = input.evidence.length
    ? await tx
        .insert(schema.evidence)
        .values(
          input.evidence.map((item) => ({
            evidenceId: item.id,
            eventId: eventRow!.id,
            tenantId: tenant.tenantId,
            type: item.type,
            source: item.source,
            summary: item.summary,
            value: item.value ?? null,
            timestamp: new Date(item.timestamp),
            reliabilityScore: item.reliabilityScore,
            metadata: item.metadata ?? null
          }))
        )
        .returning()
    : [];

  await tx.insert(schema.auditLogs).values({
    tenantId: tenant.tenantId,
    actor: `api_key:${tenant.apiKeyId}`,
    action: "event.ingested",
    subjectType: "event",
    subjectId: eventRow!.id,
    details: { eventId: input.eventId, systemId: input.systemId, severity: input.severity },
    requestId: requestId ?? null
  });

  return { event: toStoredEvent(eventRow!, evidenceRows), internalId: eventRow!.id };
}

/**
 * Ingests a single event within one transaction: upsert the system record,
 * insert the event, insert its evidence, and write an audit log entry - all
 * or nothing. Idempotent: a duplicate (tenantId, eventId) returns the
 * originally stored event instead of erroring or duplicating data.
 */
export async function ingestEvent(
  db: NexusDb,
  tenant: TenantContext,
  input: NexusEventInput,
  options: { requestId?: string; idempotencyKey?: string } = {}
): Promise<IngestEventResult> {
  const existing = await findExistingEvent(db, tenant.tenantId, input.eventId);
  if (existing) {
    return { event: existing.event, internalId: existing.internalId, idempotent: true };
  }

  const receivedAt = new Date();

  try {
    const { event, internalId } = await db.transaction((tx) =>
      insertEventWithinTransaction(
        tx as unknown as NexusDb,
        tenant,
        input,
        receivedAt,
        options.requestId,
        options.idempotencyKey
      )
    );
    return { event, internalId, idempotent: false };
  } catch (error) {
    if (isUniqueViolation(error)) {
      // Lost a race with a concurrent identical submission - the winner's
      // row is now visible, so return it as an idempotent replay rather
      // than surfacing an error for what is, from the caller's point of
      // view, a successful (if duplicate) submission.
      const raceWinner = await findExistingEvent(db, tenant.tenantId, input.eventId);
      if (raceWinner) return { event: raceWinner.event, internalId: raceWinner.internalId, idempotent: true };
    }
    throw error;
  }
}

/**
 * Ingests a batch in a single transaction: all events succeed together or
 * none are persisted. Duplicate eventIds *within* the same batch are
 * treated as idempotent repeats of the first occurrence, same as a
 * duplicate across separate requests.
 */
export async function ingestEventBatch(
  db: NexusDb,
  tenant: TenantContext,
  inputs: NexusEventInput[],
  options: { requestId?: string } = {}
): Promise<IngestEventResult[]> {
  return db.transaction(async (tx) => {
    const results: IngestEventResult[] = [];
    for (const input of inputs) {
      const existing = await findExistingEvent(tx as unknown as NexusDb, tenant.tenantId, input.eventId);
      if (existing) {
        results.push({ event: existing.event, internalId: existing.internalId, idempotent: true });
        continue;
      }
      const { event, internalId } = await insertEventWithinTransaction(
        tx as unknown as NexusDb,
        tenant,
        input,
        new Date(),
        options.requestId,
        undefined
      );
      results.push({ event, internalId, idempotent: false });
    }
    return results;
  });
}

/** Exposed for tests that need a fresh, valid-looking eventId. */
export function generateEventId(): string {
  return randomUUID();
}
