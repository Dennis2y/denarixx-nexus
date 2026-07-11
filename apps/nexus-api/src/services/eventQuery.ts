import { z } from "zod";
import { nexusSeveritySchema } from "@denarixx/event-schema";
import type { ListEventsParams } from "@denarixx/operational-memory";

const listEventsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
  systemId: z.string().min(1).optional(),
  severity: nexusSeveritySchema.optional(),
  source: z.string().min(1).optional(),
  eventType: z.string().min(1).optional(),
  correlationId: z.string().min(1).optional(),
  occurredFrom: z.string().datetime().optional().or(z.string().optional()),
  occurredTo: z.string().datetime().optional().or(z.string().optional())
});

/**
 * Parses/validates the GET /api/v1/events querystring into typed
 * ListEventsParams. Kept out of the route handler so the filtering
 * contract can be unit-tested without spinning up Fastify.
 */
export function parseListEventsQuery(rawQuery: unknown): { success: true; data: ListEventsParams } | { success: false; issues: unknown } {
  const result = listEventsQuerySchema.safeParse(rawQuery);
  if (!result.success) {
    return { success: false, issues: result.error.issues };
  }
  return { success: true, data: result.data };
}
