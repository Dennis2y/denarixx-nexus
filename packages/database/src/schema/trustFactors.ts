import { pgTable, uuid, text, timestamp, real, jsonb, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { trustAssessments } from "./trustAssessments.js";
import { trustDimensionEnum } from "./enums.js";

/**
 * One row per trust dimension per trust assessment (evidence_quantity,
 * source_reliability, agreement, freshness, conflict_penalty - see
 * @denarixx/trust-models' TRUST_DIMENSIONS). `rawValue` is jsonb since
 * TrustFactor.rawValue is `number | string`, the same convention
 * `evidence_links.value`/`reasoning_steps.detail` already use for
 * heterogeneous data. Replaced wholesale on every fresh generation, the
 * same convention `reasoning_steps` established for `explanations`.
 */
export const trustFactors = pgTable(
  "trust_factors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trustAssessmentId: uuid("trust_assessment_id")
      .notNull()
      .references(() => trustAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    dimension: trustDimensionEnum("dimension").notNull(),
    rawValue: jsonb("raw_value").notNull(),
    normalized: real("normalized").notNull(),
    weight: real("weight").notNull(),
    contribution: real("contribution").notNull(),
    rationale: text("rationale").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("trust_factors_trust_assessment_id_idx").on(table.trustAssessmentId),
    index("trust_factors_tenant_id_idx").on(table.tenantId),
    index("trust_factors_dimension_idx").on(table.dimension)
  ]
);
