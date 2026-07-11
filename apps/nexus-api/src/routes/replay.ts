import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess, ApiError } from "@denarixx/shared-types";
import type { StoredEvent } from "@denarixx/operational-memory";
import { parseReplayQuery } from "../services/eventQuery.js";

function validationErrorBody(requestId: string, issues: unknown): ApiError {
  return {
    success: false,
    error: { code: "VALIDATION_ERROR", message: "Request failed schema validation", details: issues, requestId }
  };
}

/**
 * GET /api/v1/events/replay - re-reads already-ingested, durably-stored
 * events by systemId, occurredFrom/occurredTo, and/or correlationGroupId
 * (any combination; at least one is required). Ordering matches
 * GET /api/v1/events (most recently occurred first) since this endpoint is
 * a thin, filtered read over the same events table - it is not a
 * time-travel simulation, just a bounded, paginated re-query.
 *
 * `republish=true` additionally re-publishes the returned page onto the
 * live event bus (see lib/eventBroadcaster.ts), tagged `replay: true` so
 * subscribers can distinguish it from a fresh ingestion. This never
 * re-runs correlation - replay only ever surfaces or re-announces events
 * that were already correlated (or not) at ingestion time.
 */
export const replayRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/v1/events/replay", async (request, reply) => {
    const parsed = parseReplayQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const { republish, ...filters } = parsed.data;
    const result = await app.memory.listEvents(request.tenant, filters);

    if (republish) {
      for (const event of result.items) {
        app.broadcaster.publish(request.tenant.tenantId, event, null, { replay: true });
      }
    }

    const body: ApiSuccess<StoredEvent[]> = {
      success: true,
      data: result.items,
      meta: { pagination: result.pagination, republished: republish }
    };
    return reply.status(200).send(body);
  });
};
