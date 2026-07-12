import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess, ApiError } from "@denarixx/shared-types";
import type { TrustAssessment, TrustFactor, TrustConflict } from "@denarixx/trust-models";
import { parseListTrustQuery } from "../services/trustQuery.js";

function notFoundBody(requestId: string, message: string): ApiError {
  return { success: false, error: { code: "NOT_FOUND", message, requestId } };
}

function validationErrorBody(requestId: string, issues: unknown): ApiError {
  return {
    success: false,
    error: { code: "VALIDATION_ERROR", message: "Request failed schema validation", details: issues, requestId }
  };
}

export const trustRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { riskAssessmentId: string } }>("/api/v1/trust/risk/:riskAssessmentId", async (request, reply) => {
    const assessment = await app.trustEngine.generateTrustAssessmentForRiskAssessment(request.tenant, request.params.riskAssessmentId);
    if (!assessment) {
      return reply.status(404).send(notFoundBody(request.requestId, "Risk assessment not found or not yet explained"));
    }
    const body: ApiSuccess<TrustAssessment> = { success: true, data: assessment };
    return reply.status(200).send(body);
  });

  app.post<{ Params: { decisionAssessmentId: string } }>("/api/v1/trust/decision/:decisionAssessmentId", async (request, reply) => {
    const assessment = await app.trustEngine.generateTrustAssessmentForDecisionAssessment(
      request.tenant,
      request.params.decisionAssessmentId
    );
    if (!assessment) {
      return reply.status(404).send(notFoundBody(request.requestId, "Decision assessment not found or not yet explained"));
    }
    const body: ApiSuccess<TrustAssessment> = { success: true, data: assessment };
    return reply.status(200).send(body);
  });

  app.get("/api/v1/trust", async (request, reply) => {
    const parsed = parseListTrustQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.trustEngine.listTrustAssessments(request.tenant, parsed.data);
    const body: ApiSuccess<TrustAssessment[]> = { success: true, data: result.items, meta: { pagination: result.pagination } };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { trustId: string } }>("/api/v1/trust/:trustId", async (request, reply) => {
    const assessment = await app.trustEngine.getTrustAssessment(request.tenant, request.params.trustId);
    if (!assessment) {
      return reply.status(404).send(notFoundBody(request.requestId, "Trust assessment not found"));
    }
    const body: ApiSuccess<TrustAssessment> = { success: true, data: assessment };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { trustId: string } }>("/api/v1/trust/:trustId/factors", async (request, reply) => {
    const factors = await app.trustEngine.getTrustFactors(request.tenant, request.params.trustId);
    if (factors === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Trust assessment not found"));
    }
    const body: ApiSuccess<TrustFactor[]> = { success: true, data: factors };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { trustId: string } }>("/api/v1/trust/:trustId/conflicts", async (request, reply) => {
    const conflicts = await app.trustEngine.getTrustConflicts(request.tenant, request.params.trustId);
    if (conflicts === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Trust assessment not found"));
    }
    const body: ApiSuccess<TrustConflict[]> = { success: true, data: conflicts };
    return reply.status(200).send(body);
  });
};
