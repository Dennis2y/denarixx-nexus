import { eq, inArray } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";
import type { TenantContext } from "@denarixx/shared-types";
import { findCorrelationCandidates, matchedCorrelationKeys, type EventRecord } from "@denarixx/operational-memory";
import type { CorrelateEventResult } from "./types.js";

const DEFAULT_CORRELATION_WINDOW_MINUTES = 15;

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

/**
 * Deterministic, infrastructure-level correlation - no interpretation, no
 * "probable cause", nothing generated. An event joins a correlation group
 * if and only if it shares at least one correlation key (systemId,
 * entityId, deviceId, sessionId, traceId, requestId, correlationId) with
 * another event within `windowMinutes`. Groups are created lazily: a
 * solo event with no matches is *not* placed in a group by itself - a
 * group only comes into existence the first time two or more events are
 * actually found to be related.
 *
 * Handles the "bridge" case: if the new event correlates with candidates
 * that already belong to two or more *different* existing groups, those
 * groups are merged into the earliest one (by firstEventAt) rather than
 * left fragmented.
 *
 * Idempotent per event: because candidates are looked up directly against
 * the events table (not against "has this event already been processed"),
 * events can legitimately be ingested well ahead of when they're each run
 * through `correlateEvent` (queue lag, reprocessing/backfill, out-of-order
 * processing). That means a later call for event X can discover that X -
 * or some of its candidates - were already added to a group by an earlier
 * call made for a different event. This function only ever inserts a
 * membership row for an event that doesn't already have one, and never
 * double-counts `eventCount`, so calling it more than once for events that
 * turn out to already be grouped together is a safe no-op rather than a
 * unique-constraint violation.
 *
 * Runs in its own transaction, separate from event ingestion - see
 * nexus-api's stream processor for why (ingestion must not wait on this).
 */
export async function correlateEvent(
  db: NexusDb,
  tenant: TenantContext,
  event: EventRecord,
  options: { windowMinutes?: number } = {}
): Promise<CorrelateEventResult> {
  const windowMinutes = options.windowMinutes ?? DEFAULT_CORRELATION_WINDOW_MINUTES;

  const eventKeyValues = {
    systemId: event.systemId,
    entityId: event.entityId ?? undefined,
    deviceId: event.deviceId ?? undefined,
    sessionId: event.sessionId ?? undefined,
    traceId: event.traceId ?? undefined,
    requestId: event.requestId ?? undefined,
    correlationId: event.correlationId ?? undefined
  };

  const candidates = await findCorrelationCandidates(db, tenant, {
    ...eventKeyValues,
    occurredAt: event.occurredAt,
    windowMinutes,
    excludeEventId: event.eventId
  });

  if (candidates.length === 0) {
    // No *new* matches - but this event may already belong to a group from
    // an earlier correlation pass (see idempotency note above).
    const [existing] = await db
      .select()
      .from(schema.correlationGroupEvents)
      .where(eq(schema.correlationGroupEvents.eventId, event.id));

    if (!existing) {
      return { groupId: null, matchedOn: [], mergedGroupIds: [] };
    }
    return { groupId: existing.correlationGroupId, matchedOn: existing.matchedOn, mergedGroupIds: [] };
  }

  const overallMatchedOn = unique(candidates.flatMap((c) => matchedCorrelationKeys(eventKeyValues, c)));

  return db.transaction(async (tx) => {
    const involved: EventRecord[] = [event, ...candidates];
    const involvedIds = involved.map((e) => e.id);

    const existingMemberships = await tx
      .select()
      .from(schema.correlationGroupEvents)
      .where(inArray(schema.correlationGroupEvents.eventId, involvedIds));

    const membershipByEventId = new Map(existingMemberships.map((m) => [m.eventId, m]));
    const groupIds = unique(existingMemberships.map((m) => m.correlationGroupId));

    const matchedOnFor = (member: EventRecord) =>
      member.id === event.id ? overallMatchedOn : matchedCorrelationKeys(eventKeyValues, member);

    if (groupIds.length === 0) {
      // Brand new relationship: none of the involved events belong to a
      // group yet, so create one containing all of them.
      const allTimestamps = involved.map((e) => new Date(e.occurredAt).getTime());
      const firstEventAt = new Date(Math.min(...allTimestamps));
      const lastActivityAt = new Date(Math.max(...allTimestamps));

      const [group] = await tx
        .insert(schema.correlationGroups)
        .values({
          tenantId: tenant.tenantId,
          firstEventAt,
          lastActivityAt,
          eventCount: involved.length,
          matchedKeys: overallMatchedOn
        })
        .returning();

      await tx.insert(schema.correlationGroupEvents).values(
        involved.map((member) => ({
          correlationGroupId: group!.id,
          eventId: member.id,
          tenantId: tenant.tenantId,
          matchedOn: matchedOnFor(member)
        }))
      );

      return { groupId: group!.id, matchedOn: overallMatchedOn, mergedGroupIds: [] };
    }

    if (groupIds.length === 1) {
      const groupId = groupIds[0]!;
      const newMembers = involved.filter((member) => !membershipByEventId.has(member.id));

      if (newMembers.length === 0) {
        // Every involved event is already a member of this group - a safe
        // no-op re-run (see idempotency note above).
        return { groupId, matchedOn: overallMatchedOn, mergedGroupIds: [] };
      }

      const [group] = await tx.select().from(schema.correlationGroups).where(eq(schema.correlationGroups.id, groupId));

      const newTimestamps = newMembers.map((m) => new Date(m.occurredAt).getTime());
      const newFirstEventAt = new Date(Math.min(group!.firstEventAt.getTime(), ...newTimestamps));
      const newLastActivityAt = new Date(Math.max(group!.lastActivityAt.getTime(), ...newTimestamps));

      await tx
        .update(schema.correlationGroups)
        .set({
          firstEventAt: newFirstEventAt,
          lastActivityAt: newLastActivityAt,
          eventCount: group!.eventCount + newMembers.length,
          matchedKeys: unique([...group!.matchedKeys, ...overallMatchedOn]),
          updatedAt: new Date()
        })
        .where(eq(schema.correlationGroups.id, groupId));

      await tx.insert(schema.correlationGroupEvents).values(
        newMembers.map((member) => ({
          correlationGroupId: groupId,
          eventId: member.id,
          tenantId: tenant.tenantId,
          matchedOn: matchedOnFor(member)
        }))
      );

      return { groupId, matchedOn: overallMatchedOn, mergedGroupIds: [] };
    }

    // Bridging two or more previously separate groups: merge into the
    // earliest one.
    const groups = await tx.select().from(schema.correlationGroups).where(inArray(schema.correlationGroups.id, groupIds));

    const sortedGroups = [...groups].sort((a, b) => a.firstEventAt.getTime() - b.firstEventAt.getTime());
    const target = sortedGroups[0]!;
    const losers = sortedGroups.slice(1);
    const loserIds = losers.map((g) => g.id);

    // Repoint every membership row (candidates and, if applicable, the
    // invoking event itself) that belonged to a loser group.
    await tx
      .update(schema.correlationGroupEvents)
      .set({ correlationGroupId: target.id })
      .where(inArray(schema.correlationGroupEvents.correlationGroupId, loserIds));

    // Only events with no membership row at all still need to be inserted -
    // everyone else was already a member of one of the merged groups and
    // has just been repointed above.
    const newMembers = involved.filter((member) => !membershipByEventId.has(member.id));
    const newTimestamps = newMembers.map((m) => new Date(m.occurredAt).getTime());

    const mergedFirstEventAt = new Date(Math.min(...groups.map((g) => g.firstEventAt.getTime()), ...newTimestamps));
    const mergedLastActivityAt = new Date(Math.max(...groups.map((g) => g.lastActivityAt.getTime()), ...newTimestamps));
    const mergedEventCount = groups.reduce((sum, g) => sum + g.eventCount, 0) + newMembers.length;
    const mergedMatchedKeys = unique([...groups.flatMap((g) => g.matchedKeys), ...overallMatchedOn]);

    await tx
      .update(schema.correlationGroups)
      .set({
        firstEventAt: mergedFirstEventAt,
        lastActivityAt: mergedLastActivityAt,
        eventCount: mergedEventCount,
        matchedKeys: mergedMatchedKeys,
        updatedAt: new Date()
      })
      .where(eq(schema.correlationGroups.id, target.id));

    if (newMembers.length > 0) {
      await tx.insert(schema.correlationGroupEvents).values(
        newMembers.map((member) => ({
          correlationGroupId: target.id,
          eventId: member.id,
          tenantId: tenant.tenantId,
          matchedOn: matchedOnFor(member)
        }))
      );
    }

    await tx.delete(schema.correlationGroups).where(inArray(schema.correlationGroups.id, loserIds));

    return { groupId: target.id, matchedOn: overallMatchedOn, mergedGroupIds: loserIds };
  });
}
