import { z } from "zod";
import { nexusSeveritySchema } from "./severity.js";
import { nexusEvidenceSchema } from "./evidence.js";
import { isoTimestampSchema } from "./timestamp.js";

/**
 * The full, stored NexusEvent - includes `receivedAt`, which NEXUS assigns
 * itself at ingestion time (see `nexusEventInputSchema` below for what a
 * producer actually submits). This is the shape returned by the read APIs.
 *
 * `.strict()` on the top level rejects unknown fields outright - a producer
 * sending a typo'd field name fails validation immediately instead of the
 * typo silently vanishing. `payload`/`metadata` remain deliberately open
 * (`z.record(z.unknown())`) since they're where edition-specific detail
 * belongs.
 *
 * Phase 3 addition: `entityId`/`deviceId`/`sessionId`/`traceId`/`requestId`
 * are optional correlation-hint fields. They are purely additive (existing
 * producers that never set them are unaffected) and exist so the
 * Correlation Engine (@denarixx/incident-intelligence) has real, indexed
 * columns to match on instead of reaching into `payload`.
 */
export const nexusEventSchema = z
  .object({
    eventId: z.string().uuid("eventId must be a UUID"),
    tenantId: z.string().min(1, "tenantId is required"),
    systemId: z.string().min(1, "systemId is required"),
    source: z.string().min(1, "source is required"),
    edition: z.string().min(1, "edition is required"),
    eventType: z.string().min(1, "eventType is required"),
    occurredAt: isoTimestampSchema,
    receivedAt: isoTimestampSchema,
    severity: nexusSeveritySchema,
    title: z.string().min(1, "title is required").max(200),
    description: z.string().min(1, "description is required"),
    payload: z.record(z.unknown()).default({}),
    evidence: z.array(nexusEvidenceSchema).max(50, "at most 50 evidence items per event").default([]),
    correlationId: z.string().min(1).optional(),
    parentEventId: z.string().uuid().optional(),
    entityId: z.string().min(1).optional(),
    deviceId: z.string().min(1).optional(),
    sessionId: z.string().min(1).optional(),
    traceId: z.string().min(1).optional(),
    requestId: z.string().min(1).optional(),
    tags: z.array(z.string().min(1)).max(20, "at most 20 tags per event").default([])
  })
  .strict();

export type NexusEvent = z.infer<typeof nexusEventSchema>;

/**
 * What a producer actually POSTs to the Event Gateway. Identical to
 * NexusEvent minus `receivedAt`, which the gateway assigns from its own
 * clock so "when NEXUS ingested it" can never be spoofed by a producer's
 * clock skew.
 */
export const nexusEventInputSchema = nexusEventSchema.omit({ receivedAt: true });

export type NexusEventInput = z.infer<typeof nexusEventInputSchema>;

/** Bounded batch size - large enough for real batching, small enough to keep one transaction reasonable. */
export const MAX_BATCH_SIZE = 100;

export const nexusEventBatchInputSchema = z
  .array(nexusEventInputSchema)
  .min(1, "batch must contain at least one event")
  .max(MAX_BATCH_SIZE, `batch must contain at most ${MAX_BATCH_SIZE} events`);

/** The correlation-hint fields a candidate-matching query keys off. */
export const CORRELATION_KEY_FIELDS = [
  "systemId",
  "entityId",
  "deviceId",
  "sessionId",
  "traceId",
  "requestId",
  "correlationId"
] as const;

export type CorrelationKeyField = (typeof CORRELATION_KEY_FIELDS)[number];
