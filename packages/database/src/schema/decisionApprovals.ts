import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { decisionAssessments } from "./decisionAssessments.js";
import { tenants } from "./tenants.js";
import { apiKeys } from "./apiKeys.js";
import { decisionApprovalStatusEnum } from "./enums.js";

/**
 * One required-approval slot's actual workflow row - the requirement
 * (role, reason - captured at creation time via decision_assessments'
 * requiredApprovals jsonb) plus its live disposition. `apiKeyId` is
 * nullable until a human actually acts on the approval (created rows
 * start out unassigned/pending).
 */
export const decisionApprovals = pgTable(
  "decision_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    decisionId: uuid("decision_id")
      .notNull()
      .references(() => decisionAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    apiKeyId: uuid("api_key_id").references(() => apiKeys.id, { onDelete: "set null" }),
    role: text("role").notNull(),
    status: decisionApprovalStatusEnum("status").notNull().default("pending"),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("decision_approvals_decision_id_idx").on(table.decisionId),
    index("decision_approvals_tenant_id_idx").on(table.tenantId),
    index("decision_approvals_status_idx").on(table.status)
  ]
);
