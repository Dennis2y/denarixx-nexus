import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess, ApiError } from "@denarixx/shared-types";
import type { StoredEvent } from "@denarixx/operational-memory";
import type { CorrelationGroupSummary, EventGraph } from "@denarixx/incident-intelligence";
import type { CorrelationGroupDetail } from "@denarixx/incident-intelligence";
import { parseListCorrelationGroupsQuery } from "../services/correlationQuery.js";
import { parseTimelineQuery } from "../services/eventQuery.js";

function validationErrorBody(requestId: string, issues: unknown): ApiError {
  return {
    success: false,
    error: { code: "VALIDATION_ERROR", message: "Request failed schema validation", details: issues, requestId }
  };
}

function notFoundBody(requestId: string, message: string): ApiError {
  return { success: false, error: { code: "NOT_FOUND", message, requestId } };
}

/**
 * Read-only surface over the Correlation Engine (@denarixx/incident-intelligence)
 * and the Timeline Engine (@denarixx/operational-memory). Nothing here
 * writes anything - correlation itself only ever happens via the stream
 * processor (see lib/streamProcessor.ts), triggered by ingestion.
 */
export const correlationRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/v1/correlation-groups", async (request, reply) => {
    const parsed = parseListCorrelationGroupsQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.incidentIntelligence.listCorrelationGroups(request.tenant, parsed.data);
    const body: ApiSuccess<CorrelationGroupSummary[]> = {
      success: true,
      data: result.items,
      meta: { pagination: result.pagination }
    };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { groupId: string } }>("/api/v1/correlation-groups/:groupId", async (request, reply) => {
    const detail = await app.incidentIntelligence.getCorrelationGroup(request.tenant, request.params.groupId);
    if (!detail) {
      return reply.status(404).send(notFoundBody(request.requestId, "Correlation group not found"));
    }

    const body: ApiSuccess<CorrelationGroupDetail> = { success: true, data: detail };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { eventId: string } }>("/api/v1/events/:eventId/graph", async (request, reply) => {
    const graph = await app.incidentIntelligence.getEventGraph(request.tenant, request.params.eventId);
    if (!graph) {
      return reply.status(404).send(notFoundBody(request.requestId, "Event not found"));
    }

    const body: ApiSuccess<EventGraph> = { success: true, data: graph };
    return reply.status(200).send(body);
  });

  app.get("/api/v1/timeline", async (request, reply) => {
    const parsed = parseTimelineQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.memory.getEventTimeline(request.tenant, parsed.data);
    const body: ApiSuccess<StoredEvent[]> = {
      success: true,
      data: result.items,
      meta: { pagination: result.pagination }
    };
    return reply.status(200).send(body);
  });
};
