import { z } from "zod";

export const APPROVAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export const approvalStatusSchema = z.enum(APPROVAL_STATUSES);

/**
 * A single required-approval slot on a decision, e.g. "an operator must
 * sign off before this executes". `role` is a free tenant-defined string
 * (e.g. "operator", "safety-officer") rather than a closed enum, since
 * approval roles are inherently tenant/organization-specific.
 */
export const approvalRequirementSchema = z.object({
  role: z.string().min(1).max(100),
  reason: z.string().min(1)
});
export type ApprovalRequirement = z.infer<typeof approvalRequirementSchema>;

/** One row of the actual decision_approvals workflow table - the requirement plus its current disposition. */
export const decisionApprovalSchema = z.object({
  id: z.string().min(1),
  decisionId: z.string().min(1),
  tenantId: z.string().min(1),
  apiKeyId: z.string().nullable(),
  role: z.string().min(1).max(100),
  status: approvalStatusSchema,
  comment: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});
export type DecisionApproval = z.infer<typeof decisionApprovalSchema>;
