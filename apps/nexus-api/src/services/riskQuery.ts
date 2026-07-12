import { z } from "zod";
import { riskLevelSchema, riskStatusSchema } from "@denarixx/risk-models";
import type { ListRiskAssessmentsParams } from "@denarixx/risk-engine";

const evaluateBodySchema = z.object({ eventId: z.string().uuid() }).strict();
export type EvaluateBody = z.infer<typeof evaluateBodySchema>;

export function parseEvaluateBody(rawBody: unknown): { success: true; data: EvaluateBody } | { success: false; issues: unknown } {
  const result = evaluateBodySchema.safeParse(rawBody);
  if (!result.success) return { success: false, issues: result.error.issues };
  return { success: true, data: result.data };
}

const evaluateBatchBodySchema = z
  .object({ eventIds: z.array(z.string().uuid()).min(1).max(100) })
  .strict();
export type EvaluateBatchBody = z.infer<typeof evaluateBatchBodySchema>;

export function parseEvaluateBatchBody(
  rawBody: unknown
): { success: true; data: EvaluateBatchBody } | { success: false; issues: unknown } {
  const result = evaluateBatchBodySchema.safeParse(rawBody);
  if (!result.success) return { success: false, issues: result.error.issues };
  return { success: true, data: result.data };
}

const listRiskQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
  riskLevel: riskLevelSchema.optional(),
  riskType: z.string().min(1).optional(),
  status: riskStatusSchema.optional(),
  systemId: z.string().min(1).optional(),
  entityId: z.string().min(1).optional()
});

export function parseListRiskQuery(
  rawQuery: unknown
): { success: true; data: ListRiskAssessmentsParams } | { success: false; issues: unknown } {
  const result = listRiskQuerySchema.safeParse(rawQuery);
  if (!result.success) return { success: false, issues: result.error.issues };
  return { success: true, data: result.data };
}
