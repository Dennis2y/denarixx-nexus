import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { decisionAssessments } from "./decisionAssessments.js";
import { tenants } from "./tenants.js";
import { decisionStatusEnum } from "./enums.js";

/**
 * Append-only audit trail of every decision state transition - never
 * updated or deleted, exactly mirroring risk_history's convention.
 * Covers approval-workflow transitions (proposed -> pending_approval ->
 * approved/rejected -> executed) as well as re-evaluations that changed
 * the recommended action while the decision was still proposed/pending
 * (a decision that is already approved/executed is never silently
 * overwritten - see decision_assessments' own doc comment - so those
 * later re-evaluations still land here as a "superseded" note without
 * touching the approved row).
 */
export const decisionHistory = pgTable(
  "decision_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    decisionId: uuid("decision_id")
      .notNull()
      .references(() => decisionAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    previousStatus: decisionStatusEnum("previous_status"),
    newStatus: decisionStatusEnum("new_status").notNull(),
    previousDecisionType: text("previous_decision_type"),
    newDecisionType: text("new_decision_type").notNull(),
    previousScore: integer("previous_score"),
    newScore: integer("new_score").notNull(),
    changeReason: text("change_reason").notNull(),
    actor: text("actor").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("decision_history_decision_id_idx").on(table.decisionId),
    index("decision_history_tenant_id_idx").on(table.tenantId),
    index("decision_history_created_at_idx").on(table.createdAt)
  ]
);
