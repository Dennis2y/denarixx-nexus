import { pgTable, uuid, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { explanations } from "./explanations.js";
import { reasoningSteps } from "./reasoningSteps.js";
import { evidenceSourceTypeEnum } from "./enums.js";

/**
 * One evidence citation, as a real row - backs GET
 * /api/v1/explain/:id/evidence and "does this explanation actually cite
 * something real" audits. `reasoningStepId` is nullable: most evidence
 * backs a specific reasoning step, but some backs the report's summary
 * or a narrative directly. `sourceType`/`sourceId` always resolve to a
 * row that already exists elsewhere in the pipeline (see
 * @denarixx/explanation-models' EVIDENCE_SOURCE_TYPES doc comment) - the
 * evidence engine never invents a citation.
 */
export const evidenceLinks = pgTable(
  "evidence_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    explanationId: uuid("explanation_id")
      .notNull()
      .references(() => explanations.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    reasoningStepId: uuid("reasoning_step_id").references(() => reasoningSteps.id, { onDelete: "cascade" }),
    sourceType: evidenceSourceTypeEnum("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    description: text("description").notNull(),
    value: jsonb("value"),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("evidence_links_explanation_id_idx").on(table.explanationId),
    index("evidence_links_tenant_id_idx").on(table.tenantId),
    index("evidence_links_reasoning_step_id_idx").on(table.reasoningStepId),
    index("evidence_links_source_type_idx").on(table.sourceType),
    index("evidence_links_source_id_idx").on(table.sourceId)
  ]
);
