import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { riskAssessments } from "./riskAssessments.js";
import { tenants } from "./tenants.js";
import { riskLevelEnum, riskStatusEnum } from "./enums.js";

/**
 * Append-only re-evaluation audit trail - never updated or deleted. Every
 * call to risk-engine's evaluate function that changes an existing
 * assessment's score/level/status writes exactly one row here, which is
 * what makes historical replay and trend inspection possible without
 * re-deriving anything.
 */
export const riskHistory = pgTable(
  "risk_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    riskId: uuid("risk_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    previousScore: integer("previous_score"),
    newScore: integer("new_score").notNull(),
    previousLevel: riskLevelEnum("previous_level"),
    newLevel: riskLevelEnum("new_level").notNull(),
    previousStatus: riskStatusEnum("previous_status"),
    newStatus: riskStatusEnum("new_status").notNull(),
    changeReason: text("change_reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("risk_history_risk_id_idx").on(table.riskId),
    index("risk_history_tenant_id_idx").on(table.tenantId),
    index("risk_history_created_at_idx").on(table.createdAt)
  ]
);
