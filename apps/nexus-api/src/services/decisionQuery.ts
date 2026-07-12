import { z } from "zod";
import { decisionStatusSchema, decisionPrioritySchema, decisionTypeSchema, approvalStatusSchema, decisionFeedbackTypeSchema } from "@denarixx/decision-models";
import type { ListDecisionAssessmentsParams } from "@denarixx/decision-engine";

type ParseResult<T> = { success: true; data: T } | { success: false; issues: unknown };

function parse<S extends z.ZodTypeAny>(schema: S, raw: unknown): ParseResult<z.infer<S>> {
  const result = schema.safeParse(raw);
  if (!result.success) return { success: false, issues: result.error.issues };
  return { success: true, data: result.data };
}

const evaluateBodySchema = z.object({ riskAssessmentId: z.string().uuid() }).strict();
export type EvaluateDecisionBody = z.infer<typeof evaluateBodySchema>;
export function parseEvaluateDecisionBody(rawBody: unknown): ParseResult<EvaluateDecisionBody> {
  return parse(evaluateBodySchema, rawBody);
}

const evaluateBatchBodySchema = z.object({ riskAssessmentIds: z.array(z.string().uuid()).min(1).max(100) }).strict();
export type EvaluateDecisionBatchBody = z.infer<typeof evaluateBatchBodySchema>;
export function parseEvaluateDecisionBatchBody(rawBody: unknown): ParseResult<EvaluateDecisionBatchBody> {
  return parse(evaluateBatchBodySchema, rawBody);
}

const simulateBodySchema = z
  .object({
    riskAssessmentId: z.string().uuid(),
    decisionType: decisionTypeSchema,
    decisionId: z.string().uuid().optional()
  })
  .strict();
export type SimulateDecisionBody = z.infer<typeof simulateBodySchema>;
export function parseSimulateDecisionBody(rawBody: unknown): ParseResult<SimulateDecisionBody> {
  return parse(simulateBodySchema, rawBody);
}

const listDecisionQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
  decisionStatus: decisionStatusSchema.optional(),
  decisionType: z.string().min(1).optional(),
  priority: decisionPrioritySchema.optional(),
  systemId: z.string().min(1).optional(),
  entityId: z.string().min(1).optional(),
  riskAssessmentId: z.string().uuid().optional()
});
export function parseListDecisionQuery(rawQuery: unknown): ParseResult<ListDecisionAssessmentsParams> {
  return parse(listDecisionQuerySchema, rawQuery);
}

const resolveApprovalBodySchema = z
  .object({
    status: approvalStatusSchema.exclude(["pending"]),
    comment: z.string().min(1).nullable().optional()
  })
  .strict();
export type ResolveApprovalBody = z.infer<typeof resolveApprovalBodySchema>;
export function parseResolveApprovalBody(rawBody: unknown): ParseResult<ResolveApprovalBody> {
  return parse(resolveApprovalBodySchema, rawBody);
}

const feedbackBodySchema = z
  .object({
    feedback: decisionFeedbackTypeSchema,
    comment: z.string().min(1).nullable().optional()
  })
  .strict();
export type DecisionFeedbackBody = z.infer<typeof feedbackBodySchema>;
export function parseDecisionFeedbackBody(rawBody: unknown): ParseResult<DecisionFeedbackBody> {
  return parse(feedbackBodySchema, rawBody);
}
