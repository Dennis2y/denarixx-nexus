import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess, ApiError } from "@denarixx/shared-types";
import type { RiskAssessment, RiskEvidenceItem, RiskHistoryEntry } from "@denarixx/risk-models";
import { parseEvaluateBody, parseEvaluateBatchBody, parseListRiskQuery } from "../services/riskQuery.js";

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
 * The Risk Intelligence read/write surface. Every write route
 * (`/evaluate`, `/evaluate/batch`) is a thin call into
 * @denarixx/risk-engine - all rule evaluation, scoring, and explanation
 * logic lives there, not here. Evaluation is synchronous and on-demand
 * from this route's point of view; the *automatic* evaluation of newly
 * ingested events happens out-of-band in apps/nexus-worker (see its
 * docs), not by this API being called for every event.
 */
export const riskRoutes: FastifyPluginAsync = async (app) => {
  app.post("/api/v1/risk/evaluate", async (request, reply) => {
    const parsed = parseEvaluateBody(request.body);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const assessments = await app.riskEngine.evaluateRiskForEvent(request.tenant, parsed.data.eventId);
    const body: ApiSuccess<RiskAssessment[]> = { success: true, data: assessments };
    return reply.status(200).send(body);
  });

  app.post("/api/v1/risk/evaluate/batch", async (request, reply) => {
    const parsed = parseEvaluateBatchBody(request.body);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const assessments = await app.riskEngine.evaluateRiskBatch(request.tenant, parsed.data.eventIds);
    const body: ApiSuccess<RiskAssessment[]> = { success: true, data: assessments };
    return reply.status(200).send(body);
  });

  app.get("/api/v1/risk", async (request, reply) => {
    const parsed = parseListRiskQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.riskEngine.listRiskAssessments(request.tenant, parsed.data);
    const body: ApiSuccess<RiskAssessment[]> = { success: true, data: result.items, meta: { pagination: result.pagination } };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { riskId: string } }>("/api/v1/risk/:riskId", async (request, reply) => {
    const assessment = await app.riskEngine.getRiskAssessment(request.tenant, request.params.riskId);
    if (!assessment) {
      return reply.status(404).send(notFoundBody(request.requestId, "Risk assessment not found"));
    }
    const body: ApiSuccess<RiskAssessment> = { success: true, data: assessment };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { riskId: string } }>("/api/v1/risk/:riskId/evidence", async (request, reply) => {
    const evidence = await app.riskEngine.getRiskEvidence(request.tenant, request.params.riskId);
    if (evidence === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Risk assessment not found"));
    }
    const body: ApiSuccess<RiskEvidenceItem[]> = { success: true, data: evidence };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { riskId: string } }>("/api/v1/risk/:riskId/history", async (request, reply) => {
    const history = await app.riskEngine.getRiskHistory(request.tenant, request.params.riskId);
    if (history === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Risk assessment not found"));
    }
    const body: ApiSuccess<RiskHistoryEntry[]> = { success: true, data: history };
    return reply.status(200).send(body);
  });
};
