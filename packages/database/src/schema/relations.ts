import { relations } from "drizzle-orm";
import { tenants } from "./tenants.js";
import { systems } from "./systems.js";
import { apiKeys } from "./apiKeys.js";
import { events } from "./events.js";
import { evidence } from "./evidence.js";

export const tenantsRelations = relations(tenants, ({ many }) => ({
  systems: many(systems),
  apiKeys: many(apiKeys),
  events: many(events)
}));

export const systemsRelations = relations(systems, ({ one, many }) => ({
  tenant: one(tenants, { fields: [systems.tenantId], references: [tenants.id] }),
  events: many(events)
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  tenant: one(tenants, { fields: [events.tenantId], references: [tenants.id] }),
  system: one(systems, { fields: [events.systemRecordId], references: [systems.id] }),
  evidence: many(evidence)
}));

export const evidenceRelations = relations(evidence, ({ one }) => ({
  event: one(events, { fields: [evidence.eventId], references: [events.id] })
}));
