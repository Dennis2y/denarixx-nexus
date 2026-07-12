import { pgTable, uuid, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenants.js";

/**
 * A system is auto-registered (upserted) the first time NEXUS sees an event
 * with a given (tenantId, systemId) pair - there is no separate
 * registration step required in Phase 2. `systemKey` is the raw string a
 * producer supplies as NexusEvent.systemId.
 */
export const systems = pgTable(
  "systems",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    systemKey: text("system_key").notNull(),
    edition: text("edition").notNull(),
    /**
     * Phase 4: an operator-set criticality tier ("standard" | "elevated" |
     * "critical" by default, but any string a tenant's
     * RiskTenantConfig.criticalityMultipliers defines) feeding the
     * systemCriticality risk-scoring factor (@denarixx/risk-scoring).
     * Defaults to "standard" on auto-registration - nothing here infers
     * criticality from event volume or severity; it is a deliberate,
     * explicit operator setting.
     */
    criticality: text("criticality").notNull().default("standard"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("systems_tenant_id_system_key_key").on(table.tenantId, table.systemKey),
    index("systems_tenant_id_idx").on(table.tenantId)
  ]
);
