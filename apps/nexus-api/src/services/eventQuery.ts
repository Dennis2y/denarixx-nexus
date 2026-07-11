import { z } from "zod";
import { nexusSeveritySchema } from "@denarixx/event-schema";
import type { ListEventsParams, TimelineParams } from "@denarixx/operational-memory";

const listEventsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
  systemId: z.string().min(1).optional(),
  severity: nexusSeveritySchema.optional(),
  source: z.string().min(1).optional(),
  eventType: z.string().min(1).optional(),
  correlationId: z.string().min(1).optional(),
  entityId: z.string().min(1).optional(),
  correlationGroupId: z.string().min(1).optional(),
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

const timelineQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(200).default(50),
    systemId: z.string().min(1).optional(),
    eventIds: z
      .string()
      .min(1)
      .optional()
      .transform((value) => (value ? value.split(",").map((v) => v.trim()).filter(Boolean) : undefined)),
    around: z.string().datetime().optional(),
    before: z.string().datetime().optional(),
    after: z.string().datetime().optional(),
    windowMinutes: z.coerce.number().int().positive().max(24 * 60).optional()
  })
  .refine((value) => Boolean(value.systemId) || Boolean(value.eventIds && value.eventIds.length > 0), {
    message: "Either systemId or eventIds (comma-separated) is required"
  });

/**
 * Parses/validates the GET /api/v1/timeline querystring. `eventIds` arrives
 * as a comma-separated list of internal event ids (e.g. copied from a
 * correlation group's member list) since a repeated query key would be
 * more awkward for simple HTTP clients to construct.
 */
export function parseTimelineQuery(rawQuery: unknown): { success: true; data: TimelineParams } | { success: false; issues: unknown } {
  const result = timelineQuerySchema.safeParse(rawQuery);
  if (!result.success) {
    return { success: false, issues: result.error.issues };
  }
  return { success: true, data: result.data };
}

const replayQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().positive().max(200).default(50),
    systemId: z.string().min(1).optional(),
    correlationGroupId: z.string().min(1).optional(),
    occurredFrom: z.string().datetime().optional(),
    occurredTo: z.string().datetime().optional(),
    republish: z.coerce.boolean().default(false)
  })
  .refine((value) => Boolean(value.systemId) || Boolean(value.correlationGroupId) || Boolean(value.occurredFrom || value.occurredTo), {
    message: "At least one of systemId, correlationGroupId, or an occurredFrom/occurredTo range is required"
  });

export type ReplayQuery = z.infer<typeof replayQuerySchema>;

/** Parses/validates the GET /api/v1/events/replay querystring. */
export function parseReplayQuery(rawQuery: unknown): { success: true; data: ReplayQuery } | { success: false; issues: unknown } {
  const result = replayQuerySchema.safeParse(rawQuery);
  if (!result.success) {
    return { success: false, issues: result.error.issues };
  }
  return { success: true, data: result.data };
}
