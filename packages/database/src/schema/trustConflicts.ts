import { sql } from "drizzle-orm";
import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";
import { trustAssessments } from "./trustAssessments.js";
import { trustConflictTypeEnum, trustConflictSeverityEnum } from "./enums.js";

/**
 * One row per detected conflict/gap (evidence_contradiction,
 * missing_evidence, stale_evidence, source_disagreement,
 * unresolved_limitation - see @denarixx/trust-models' TRUST_CONFLICT_TYPES).
 * `sourceIds` always resolves to real evidence links/rows already produced
 * elsewhere in the pipeline - nothing here is invented. Replaced
 * wholesale on every fresh generation, the same convention
 * `reasoning_steps`/`trust_factors` established.
 */
export const trustConflicts = pgTable(
  "trust_conflicts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trustAssessmentId: uuid("trust_assessment_id")
      .notNull()
      .references(() => trustAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    type: trustConflictTypeEnum("type").notNull(),
    severity: trustConflictSeverityEnum("severity").notNull(),
    description: text("description").notNull(),
    sourceIds: text("source_ids")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("trust_conflicts_trust_assessment_id_idx").on(table.trustAssessmentId),
    index("trust_conflicts_tenant_id_idx").on(table.tenantId),
    index("trust_conflicts_type_idx").on(table.type),
    index("trust_conflicts_severity_idx").on(table.severity)
  ]
);
