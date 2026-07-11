import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { riskAssessments } from "./riskAssessments.js";
import { tenants } from "./tenants.js";
import { apiKeys } from "./apiKeys.js";

/** A human operator's note on a risk assessment - never machine-generated. */
export const riskAnnotations = pgTable(
  "risk_annotations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    riskId: uuid("risk_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    authorApiKeyId: uuid("author_api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    note: text("note").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index("risk_annotations_risk_id_idx").on(table.riskId),
    index("risk_annotations_tenant_id_idx").on(table.tenantId)
  ]
);
