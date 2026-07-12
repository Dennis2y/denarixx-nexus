import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess, ApiError } from "@denarixx/shared-types";
import type { ExplainabilityReport, ReasoningStep, EvidenceLink } from "@denarixx/explanation-models";
import { parseListExplainQuery } from "../services/explainQuery.js";

function notFoundBody(requestId: string, message: string): ApiError {
  return { success: false, error: { code: "NOT_FOUND", message, requestId } };
}

function validationErrorBody(requestId: string, issues: unknown): ApiError {
  return {
    success: false,
    error: { code: "VALIDATION_ERROR", message: "Request failed schema validation", details: issues, requestId }
  };
}

/**
 * The Explainability Engine's read/generate surface - the 6 routes the
 * Phase 6 spec's API section names: generate-for-risk, generate-for-
 * decision, list, get-by-id, reasoning, evidence. Every write route is a
 * thin call into @denarixx/explainability-engine - all reasoning, evidence
 * grounding, narrative generation, and persistence lives there, not here.
 * A report's ruleMatches/policyMatches/narratives/visualGraphs are
 * already inline on the full GET /:explanationId response, so they don't
 * need their own routes beyond that - mirrors how decision routes kept
 * the surface to what's actually needed rather than one route per field.
 */
export const explainRoutes: FastifyPluginAsync = async (app) => {
  app.post<{ Params: { riskAssessmentId: string } }>(
    "/api/v1/explain/risk/:riskAssessmentId",
    async (request, reply) => {
      const report = await app.explainabilityEngine.generateExplanationForRiskAssessment(
        request.tenant,
        request.params.riskAssessmentId
      );
      if (!report) {
        return reply.status(404).send(notFoundBody(request.requestId, "Risk assessment not found"));
      }
      const body: ApiSuccess<ExplainabilityReport> = { success: true, data: report };
      return reply.status(200).send(body);
    }
  );

  app.post<{ Params: { decisionAssessmentId: string } }>(
    "/api/v1/explain/decision/:decisionAssessmentId",
    async (request, reply) => {
      const report = await app.explainabilityEngine.generateExplanationForDecisionAssessment(
        request.tenant,
        request.params.decisionAssessmentId
      );
      if (!report) {
        return reply.status(404).send(notFoundBody(request.requestId, "Decision assessment not found"));
      }
      const body: ApiSuccess<ExplainabilityReport> = { success: true, data: report };
      return reply.status(200).send(body);
    }
  );

  app.get("/api/v1/explain", async (request, reply) => {
    const parsed = parseListExplainQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.explainabilityEngine.listExplanations(request.tenant, parsed.data);
    const body: ApiSuccess<ExplainabilityReport[]> = { success: true, data: result.items, meta: { pagination: result.pagination } };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { explanationId: string } }>("/api/v1/explain/:explanationId", async (request, reply) => {
    const report = await app.explainabilityEngine.getExplanation(request.tenant, request.params.explanationId);
    if (!report) {
      return reply.status(404).send(notFoundBody(request.requestId, "Explanation not found"));
    }
    const body: ApiSuccess<ExplainabilityReport> = { success: true, data: report };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { explanationId: string } }>("/api/v1/explain/:explanationId/reasoning", async (request, reply) => {
    const steps = await app.explainabilityEngine.getReasoningSteps(request.tenant, request.params.explanationId);
    if (steps === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Explanation not found"));
    }
    const body: ApiSuccess<ReasoningStep[]> = { success: true, data: steps };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { explanationId: string } }>("/api/v1/explain/:explanationId/evidence", async (request, reply) => {
    const links = await app.explainabilityEngine.getEvidenceLinks(request.tenant, request.params.explanationId);
    if (links === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Explanation not found"));
    }
    const body: ApiSuccess<EvidenceLink[]> = { success: true, data: links };
    return reply.status(200).send(body);
  });
};
