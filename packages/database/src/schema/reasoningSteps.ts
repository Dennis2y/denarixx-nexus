import { pgTable, uuid, text, timestamp, integer, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { explanations } from "./explanations.js";
import { reasoningTraceTypeEnum } from "./enums.js";

/**
 * One ordered step of an explanation's reasoning chain, as a real row -
 * backs GET /api/v1/explain/:id/reasoning and per-step evidence lookups.
 * `reasoningChain` on `explanations` is a denormalized jsonb copy of
 * exactly these rows (ordered by stepOrder) for fast single-row reads;
 * this table is the source of truth. `traceType` is one of the six kinds
 * @denarixx/explanation-models' REASONING_TRACE_TYPES names (rule, risk,
 * policy, decision, timeline, correlation).
 */
export const reasoningSteps = pgTable(
  "reasoning_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    explanationId: uuid("explanation_id")
      .notNull()
      .references(() => explanations.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    stepOrder: integer("step_order").notNull(),
    traceType: reasoningTraceTypeEnum("trace_type").notNull(),
    description: text("description").notNull(),
    sourceId: text("source_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }),
    detail: jsonb("detail").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("reasoning_steps_explanation_id_idx").on(table.explanationId),
    index("reasoning_steps_tenant_id_idx").on(table.tenantId),
    index("reasoning_steps_trace_type_idx").on(table.traceType),
    index("reasoning_steps_step_order_idx").on(table.stepOrder)
  ]
);
