import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import type { ApiSuccess, ApiError } from "@denarixx/shared-types";
import type { StoredEvent, IngestEventResult } from "@denarixx/operational-memory";
import { handleEventSubmission, handleEventBatchSubmission } from "../services/eventIngestion.js";
import { parseListEventsQuery } from "../services/eventQuery.js";

/**
 * Hands a freshly-ingested event to the stream processor for
 * correlate+publish (see lib/streamProcessor.ts) - fire-and-forget from the
 * route's point of view, never awaited, so it cannot add latency to the
 * ingestion response. Idempotent replays are deliberately *not*
 * re-enqueued: the event was already processed the first time it was
 * ingested, and correlateEvent's idempotency guarantee (see
 * packages/incident-intelligence/src/correlate.ts) makes re-enqueueing
 * safe but wasteful, so this skips it as a small efficiency choice, not a
 * correctness requirement.
 */
function enqueueForProcessing(app: FastifyInstance, tenant: { tenantId: string; apiKeyId: string }, result: IngestEventResult) {
  if (result.idempotent) return;
  app.streamProcessor.enqueue({ tenant, event: { ...result.event, id: result.internalId } });
}

function validationErrorBody(requestId: string, issues: unknown): ApiError {
  return {
    success: false,
    error: {
      code: "VALIDATION_ERROR",
      message: "Request failed schema validation",
      details: issues,
      requestId
    }
  };
}

export const eventRoutes: FastifyPluginAsync = async (app) => {
  app.post("/api/v1/events", async (request, reply) => {
    const idempotencyKeyHeader = request.headers["idempotency-key"];
    const idempotencyKey = typeof idempotencyKeyHeader === "string" ? idempotencyKeyHeader : undefined;

    const startedAt = Date.now();
    const outcome = await handleEventSubmission(
      { memory: app.memory, tenant: request.tenant, requestId: request.requestId, idempotencyKey },
      request.body
    );

    if (outcome.kind === "rejected") {
      const code = outcome.reason === "tenant_mismatch" ? "TENANT_MISMATCH" : "VALIDATION_ERROR";
      const body: ApiError = {
        success: false,
        error: { code, message: "Event rejected", details: outcome.issues, requestId: request.requestId }
      };
      return reply.status(400).send(body);
    }

    app.metrics.recordEventIngested(Date.now() - startedAt);
    enqueueForProcessing(app, request.tenant, outcome.result);

    const body: ApiSuccess<StoredEvent> = {
      success: true,
      data: outcome.result.event,
      meta: outcome.result.idempotent ? { idempotent: true } : undefined
    };
    return reply.status(outcome.result.idempotent ? 200 : 201).send(body);
  });

  app.post("/api/v1/events/batch", async (request, reply) => {
    const startedAt = Date.now();
    const outcome = await handleEventBatchSubmission(
      { memory: app.memory, tenant: request.tenant, requestId: request.requestId },
      request.body
    );

    if (outcome.kind === "rejected") {
      const code = outcome.reason === "tenant_mismatch" ? "TENANT_MISMATCH" : "VALIDATION_ERROR";
      const body: ApiError = {
        success: false,
        error: { code, message: "Batch rejected", details: outcome.issues, requestId: request.requestId }
      };
      return reply.status(400).send(body);
    }

    const perEventLatency = (Date.now() - startedAt) / Math.max(1, outcome.results.length);
    for (const result of outcome.results) {
      app.metrics.recordEventIngested(perEventLatency);
      enqueueForProcessing(app, request.tenant, result);
    }

    const body: ApiSuccess<IngestEventResult[]> = { success: true, data: outcome.results };
    return reply.status(201).send(body);
  });

  app.get("/api/v1/events", async (request, reply) => {
    const parsed = parseListEventsQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.memory.listEvents(request.tenant, parsed.data);
    const body: ApiSuccess<StoredEvent[]> = {
      success: true,
      data: result.items,
      meta: { pagination: result.pagination }
    };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { eventId: string } }>("/api/v1/events/:eventId", async (request, reply) => {
    const event = await app.memory.getEventById(request.tenant, request.params.eventId);
    if (!event) {
      const body: ApiError = {
        success: false,
        error: { code: "NOT_FOUND", message: "Event not found", requestId: request.requestId }
      };
      return reply.status(404).send(body);
    }

    const body: ApiSuccess<StoredEvent> = { success: true, data: event };
    return reply.status(200).send(body);
  });
};
