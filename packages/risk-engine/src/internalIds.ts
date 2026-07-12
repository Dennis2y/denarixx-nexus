import { inArray } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";

/** Translates internal database event ids back to their public, producer-supplied eventId strings - never the other way round, and never exposed as internal ids over any public API. */
export async function resolvePublicEventIds(db: NexusDb, internalIds: string[]): Promise<string[]> {
  if (internalIds.length === 0) return [];
  const rows = await db.select({ id: schema.events.id, eventId: schema.events.eventId }).from(schema.events).where(inArray(schema.events.id, internalIds));
  const byId = new Map(rows.map((r) => [r.id, r.eventId]));
  return internalIds.map((id) => byId.get(id)).filter((v): v is string => Boolean(v));
}
