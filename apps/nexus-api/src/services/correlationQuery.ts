import { z } from "zod";
import type { ListCorrelationGroupsParams } from "@denarixx/incident-intelligence";

const listCorrelationGroupsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(20),
  status: z.enum(["active", "closed"]).optional(),
  activeThresholdMinutes: z.coerce.number().int().positive().max(24 * 60).optional()
});

/** Parses/validates the GET /api/v1/correlation-groups querystring. */
export function parseListCorrelationGroupsQuery(
  rawQuery: unknown
): { success: true; data: ListCorrelationGroupsParams } | { success: false; issues: unknown } {
  const result = listCorrelationGroupsQuerySchema.safeParse(rawQuery);
  if (!result.success) {
    return { success: false, issues: result.error.issues };
  }
  return { success: true, data: result.data };
}
