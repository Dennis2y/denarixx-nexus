import type { FastifyPluginAsync } from "fastify";
import type { ApiSuccess, ApiError } from "@denarixx/shared-types";
import type { DecisionAssessment, DecisionOption, DecisionHistoryEntry, DecisionApproval, DecisionFeedbackRecord, DecisionSimulationResult } from "@denarixx/decision-models";
import {
  parseEvaluateDecisionBody,
  parseEvaluateDecisionBatchBody,
  parseSimulateDecisionBody,
  parseListDecisionQuery,
  parseResolveApprovalBody,
  parseDecisionFeedbackBody
} from "../services/decisionQuery.js";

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
 * The Decision Intelligence read/write surface. Every write route is a
 * thin call into @denarixx/decision-engine - all option generation,
 * policy evaluation, ranking, trade-off analysis, and persistence lives
 * there, not here. The 6 routes explicitly listed in the Phase 5 spec's
 * API section are: evaluate, simulate, list, get-by-id, history,
 * options. Three additional routes (approvals list, approval resolve,
 * feedback) are included beyond that list - without them the spec's own
 * "Human approval" and "Decision history ... effectiveness" requirements
 * would have no way to actually be exercised end-to-end over HTTP; see
 * the Phase 5 final report's "known limitations" for the full rationale.
 */
export const decisionRoutes: FastifyPluginAsync = async (app) => {
  app.post("/api/v1/decision/evaluate", async (request, reply) => {
    const parsed = parseEvaluateDecisionBody(request.body);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const decision = await app.decisionEngine.evaluateDecisionForRiskAssessment(request.tenant, parsed.data.riskAssessmentId);
    if (!decision) {
      return reply.status(404).send(notFoundBody(request.requestId, "Risk assessment not found"));
    }
    const body: ApiSuccess<DecisionAssessment> = { success: true, data: decision };
    return reply.status(200).send(body);
  });

  app.post("/api/v1/decision/evaluate/batch", async (request, reply) => {
    const parsed = parseEvaluateDecisionBatchBody(request.body);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const decisions = await app.decisionEngine.evaluateDecisionBatch(request.tenant, parsed.data.riskAssessmentIds);
    const body: ApiSuccess<DecisionAssessment[]> = { success: true, data: decisions };
    return reply.status(200).send(body);
  });

  app.post("/api/v1/decision/simulate", async (request, reply) => {
    const parsed = parseSimulateDecisionBody(request.body);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.decisionEngine.simulateDecision(request.tenant, parsed.data);
    if (!result) {
      return reply.status(404).send(notFoundBody(request.requestId, "Risk assessment not found"));
    }
    const body: ApiSuccess<DecisionSimulationResult> = { success: true, data: result };
    return reply.status(200).send(body);
  });

  app.get("/api/v1/decision", async (request, reply) => {
    const parsed = parseListDecisionQuery(request.query);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const result = await app.decisionEngine.listDecisionAssessments(request.tenant, parsed.data);
    const body: ApiSuccess<DecisionAssessment[]> = { success: true, data: result.items, meta: { pagination: result.pagination } };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { decisionId: string } }>("/api/v1/decision/:decisionId", async (request, reply) => {
    const decision = await app.decisionEngine.getDecisionAssessment(request.tenant, request.params.decisionId);
    if (!decision) {
      return reply.status(404).send(notFoundBody(request.requestId, "Decision not found"));
    }
    const body: ApiSuccess<DecisionAssessment> = { success: true, data: decision };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { decisionId: string } }>("/api/v1/decision/:decisionId/history", async (request, reply) => {
    const history = await app.decisionEngine.getDecisionHistory(request.tenant, request.params.decisionId);
    if (history === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Decision not found"));
    }
    const body: ApiSuccess<DecisionHistoryEntry[]> = { success: true, data: history };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { decisionId: string } }>("/api/v1/decision/:decisionId/options", async (request, reply) => {
    const options = await app.decisionEngine.getDecisionOptions(request.tenant, request.params.decisionId);
    if (options === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Decision not found"));
    }
    const body: ApiSuccess<DecisionOption[]> = { success: true, data: options };
    return reply.status(200).send(body);
  });

  app.get<{ Params: { decisionId: string } }>("/api/v1/decision/:decisionId/approvals", async (request, reply) => {
    const approvals = await app.decisionEngine.listDecisionApprovals(request.tenant, request.params.decisionId);
    if (approvals === null) {
      return reply.status(404).send(notFoundBody(request.requestId, "Decision not found"));
    }
    const body: ApiSuccess<DecisionApproval[]> = { success: true, data: approvals };
    return reply.status(200).send(body);
  });

  app.post<{ Params: { decisionId: string; approvalId: string } }>(
    "/api/v1/decision/:decisionId/approvals/:approvalId/resolve",
    async (request, reply) => {
      const parsed = parseResolveApprovalBody(request.body);
      if (!parsed.success) {
        return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
      }

      let approval: DecisionApproval | null;
      try {
        approval = await app.decisionEngine.resolveDecisionApproval(request.tenant, request.params.decisionId, request.params.approvalId, {
          status: parsed.data.status,
          comment: parsed.data.comment ?? null,
          apiKeyId: request.tenant.apiKeyId
        });
      } catch (err) {
        return reply.status(409).send({
          success: false,
          error: { code: "CONFLICT", message: err instanceof Error ? err.message : "Approval already resolved", requestId: request.requestId }
        } satisfies ApiError);
      }

      if (!approval) {
        return reply.status(404).send(notFoundBody(request.requestId, "Approval not found"));
      }
      const body: ApiSuccess<DecisionApproval> = { success: true, data: approval };
      return reply.status(200).send(body);
    }
  );

  app.post<{ Params: { decisionId: string } }>("/api/v1/decision/:decisionId/feedback", async (request, reply) => {
    const parsed = parseDecisionFeedbackBody(request.body);
    if (!parsed.success) {
      return reply.status(400).send(validationErrorBody(request.requestId, parsed.issues));
    }

    const feedback = await app.decisionEngine.recordDecisionFeedback(request.tenant, request.params.decisionId, request.tenant.apiKeyId, {
      feedback: parsed.data.feedback,
      comment: parsed.data.comment ?? null
    });
    if (!feedback) {
      return reply.status(404).send(notFoundBody(request.requestId, "Decision not found"));
    }
    const body: ApiSuccess<DecisionFeedbackRecord> = { success: true, data: feedback };
    return reply.status(201).send(body);
  });
};
