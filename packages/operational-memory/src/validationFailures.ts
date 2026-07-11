import { schema, type NexusDb } from "@denarixx/database";
import type { RecordValidationFailureInput } from "./types.js";

/**
 * Persists a malformed submission for audit/debugging purposes. Deliberately
 * has no bearing on the main `events` table - a validation failure never
 * touches events/evidence, per the rule that malformed data must never
 * reach the main event pipeline.
 */
export async function recordValidationFailure(db: NexusDb, input: RecordValidationFailureInput): Promise<void> {
  await db.insert(schema.validationFailures).values({
    tenantId: input.tenantId ?? null,
    apiKeyId: input.apiKeyId ?? null,
    rawPayload: input.rawPayload as object,
    issues: input.issues as object,
    requestId: input.requestId ?? null
  });
}
