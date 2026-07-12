import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { decisionAssessments } from "./decisionAssessments.js";
import { tenants } from "./tenants.js";
import { apiKeys } from "./apiKeys.js";
import { decisionFeedbackTypeEnum } from "./enums.js";

/**
 * Operator feedback on whether a decision's recommendation was
 * effective, captured for a future tuning pass - not consumed by
 * decision-ranking itself in Phase 5 (same "no self-reinforcing,
 * unexplainable adjustment" boundary risk_feedback documents).
 */
export const decisionFeedback = pgTable(
  "decision_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    decisionId: uuid("decision_id")
      .notNull()
      .references(() => decisionAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    apiKeyId: uuid("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    feedback: decisionFeedbackTypeEnum("feedback").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("decision_feedback_decision_id_idx").on(table.decisionId),
    index("decision_feedback_tenant_id_idx").on(table.tenantId)
  ]
);
