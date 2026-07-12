import { eq } from "drizzle-orm";
import { schema, type NexusDb } from "@denarixx/database";

/** Marks an event as risk-evaluated (see events.riskEvaluatedAt doc comment in the schema) - the background worker's queue signal. */
export async function markEventRiskEvaluated(db: NexusDb, internalEventId: string, at: string): Promise<void> {
  await db.update(schema.events).set({ riskEvaluatedAt: new Date(at) }).where(eq(schema.events.id, internalEventId));
}
