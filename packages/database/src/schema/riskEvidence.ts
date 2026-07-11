import { pgTable, uuid, text, timestamp, jsonb, real, index } from "drizzle-orm/pg-core";
import { riskAssessments } from "./riskAssessments.js";
import { tenants } from "./tenants.js";
import { riskEvidenceKindEnum } from "./enums.js";

/**
 * One cited, verifiable piece of support behind a risk assessment - see
 * @denarixx/risk-models's RiskEvidenceItem doc comment. `refId` is
 * heterogeneous by design (a public eventId, a correlation group uuid, or
 * a previous riskId depending on `kind`), so it is stored as text rather
 * than a typed FK.
 */
export const riskEvidence = pgTable(
  "risk_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    riskId: uuid("risk_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: riskEvidenceKindEnum("kind").notNull(),
    refId: text("ref_id").notNull(),
    description: text("description").notNull(),
    value: jsonb("value"),
    weight: real("weight").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("risk_evidence_risk_id_idx").on(table.riskId),
    index("risk_evidence_tenant_id_idx").on(table.tenantId)
  ]
);
