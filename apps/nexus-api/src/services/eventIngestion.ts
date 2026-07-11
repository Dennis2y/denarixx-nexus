import { nexusEventInputSchema, nexusEventBatchInputSchema } from "@denarixx/event-schema";
import type { NexusEventInput } from "@denarixx/event-schema";
import type { TenantContext } from "@denarixx/shared-types";
import type { OperationalMemory, IngestEventResult } from "@denarixx/operational-memory";

export interface IngestionContext {
  memory: OperationalMemory;
  tenant: TenantContext;
  requestId: string;
  idempotencyKey?: string;
}

export type IngestionOutcome =
  | { kind: "accepted"; result: IngestEventResult }
  | { kind: "rejected"; reason: "validation" | "tenant_mismatch"; issues: unknown };

/**
 * Business logic for single-event submission, deliberately kept out of the
 * route handler: schema validation, the tenantId-matches-auth-context
 * check, validation-failure recording on rejection, and the actual
 * ingestion call all happen here so this can be unit-tested independently
 * of Fastify.
 */
export async function handleEventSubmission(
  ctx: IngestionContext,
  rawBody: unknown
): Promise<IngestionOutcome> {
  const parsed = nexusEventInputSchema.safeParse(rawBody);

  if (!parsed.success) {
    await ctx.memory.recordValidationFailure({
      tenantId: ctx.tenant.tenantId,
      apiKeyId: ctx.tenant.apiKeyId,
      rawPayload: rawBody,
      issues: parsed.error.issues,
      requestId: ctx.requestId
    });
    return { kind: "rejected", reason: "validation", issues: parsed.error.issues };
  }

  if (parsed.data.tenantId !== ctx.tenant.tenantId) {
    await ctx.memory.recordValidationFailure({
      tenantId: ctx.tenant.tenantId,
      apiKeyId: ctx.tenant.apiKeyId,
      rawPayload: rawBody,
      issues: [{ path: ["tenantId"], message: "tenantId does not match the authenticated tenant" }],
      requestId: ctx.requestId
    });
    return {
      kind: "rejected",
      reason: "tenant_mismatch",
      issues: [{ path: ["tenantId"], message: "tenantId does not match the authenticated tenant" }]
    };
  }

  const result = await ctx.memory.ingestEvent(ctx.tenant, parsed.data, {
    requestId: ctx.requestId,
    idempotencyKey: ctx.idempotencyKey
  });

  return { kind: "accepted", result };
}

export type BatchIngestionOutcome =
  | { kind: "accepted"; results: IngestEventResult[] }
  | { kind: "rejected"; reason: "validation" | "tenant_mismatch"; issues: unknown };

/**
 * Batch submission is all-or-nothing: any schema failure or tenant mismatch
 * anywhere in the array rejects the whole request (and records one
 * validation-failure row for the whole payload) rather than partially
 * applying it.
 */
export async function handleEventBatchSubmission(
  ctx: IngestionContext,
  rawBody: unknown
): Promise<BatchIngestionOutcome> {
  const parsed = nexusEventBatchInputSchema.safeParse(rawBody);

  if (!parsed.success) {
    await ctx.memory.recordValidationFailure({
      tenantId: ctx.tenant.tenantId,
      apiKeyId: ctx.tenant.apiKeyId,
      rawPayload: rawBody,
      issues: parsed.error.issues,
      requestId: ctx.requestId
    });
    return { kind: "rejected", reason: "validation", issues: parsed.error.issues };
  }

  const mismatchIndex = parsed.data.findIndex((item: NexusEventInput) => item.tenantId !== ctx.tenant.tenantId);
  if (mismatchIndex !== -1) {
    const issues = [
      { path: [mismatchIndex, "tenantId"], message: "tenantId does not match the authenticated tenant" }
    ];
    await ctx.memory.recordValidationFailure({
      tenantId: ctx.tenant.tenantId,
      apiKeyId: ctx.tenant.apiKeyId,
      rawPayload: rawBody,
      issues,
      requestId: ctx.requestId
    });
    return { kind: "rejected", reason: "tenant_mismatch", issues };
  }

  const results = await ctx.memory.ingestEventBatch(ctx.tenant, parsed.data, { requestId: ctx.requestId });
  return { kind: "accepted", results };
}
