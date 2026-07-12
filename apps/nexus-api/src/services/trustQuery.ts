import { z } from "zod";
import { trustSubjectTypeSchema } from "@denarixx/trust-models";
import type { ListTrustAssessmentsParams } from "@denarixx/trust-engine";

type ParseResult<T> = { success: true; data: T } | { success: false; issues: unknown };

function parse<S extends z.ZodTypeAny>(schema: S, raw: unknown): ParseResult<z.infer<S>> {
  const result = schema.safeParse(raw);
  if (!result.success) return { success: false, issues: result.error.issues };
  return { success: true, data: result.data };
}

const listTrustQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
  subjectType: trustSubjectTypeSchema.optional(),
  systemId: z.string().min(1).optional(),
  entityId: z.string().min(1).optional()
});
export function parseListTrustQuery(rawQuery: unknown): ParseResult<ListTrustAssessmentsParams> {
  return parse(listTrustQuerySchema, rawQuery);
}
