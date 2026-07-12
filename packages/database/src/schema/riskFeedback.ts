import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { riskAssessments } from "./riskAssessments.js";
import { tenants } from "./tenants.js";
import { apiKeys } from "./apiKeys.js";
import { riskFeedbackTypeEnum } from "./enums.js";

/**
 * Operator feedback on whether an assessment was correct - captured for a
 * future tuning pass, not consumed by anything in Phase 4 itself (no
 * feedback loop is wired into scoring yet - that would risk becoming a
 * self-reinforcing, unexplainable adjustment, which is explicitly out of
 * scope here).
 */
export const riskFeedback = pgTable(
  "risk_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    riskId: uuid("risk_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    apiKeyId: uuid("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    feedback: riskFeedbackTypeEnum("feedback").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("risk_feedback_risk_id_idx").on(table.riskId),
    index("risk_feedback_tenant_id_idx").on(table.tenantId)
  ]
);
