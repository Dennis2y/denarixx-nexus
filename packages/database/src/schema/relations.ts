import { relations } from "drizzle-orm";
import { tenants } from "./tenants.js";
import { systems } from "./systems.js";
import { apiKeys } from "./apiKeys.js";
import { events } from "./events.js";
import { evidence } from "./evidence.js";
import { correlationGroups } from "./correlationGroups.js";
import { correlationGroupEvents } from "./correlationGroupEvents.js";
import { riskRules } from "./riskRules.js";
import { riskAssessments } from "./riskAssessments.js";
import { riskEvidence } from "./riskEvidence.js";
import { riskHistory } from "./riskHistory.js";
import { riskAnnotations } from "./riskAnnotations.js";
import { riskFeedback } from "./riskFeedback.js";
import { decisionAssessments } from "./decisionAssessments.js";
import { decisionOptions } from "./decisionOptions.js";
import { decisionPolicies } from "./decisionPolicies.js";
import { decisionHistory } from "./decisionHistory.js";
import { decisionFeedback } from "./decisionFeedback.js";
import { decisionSimulations } from "./decisionSimulations.js";
import { decisionApprovals } from "./decisionApprovals.js";

export const tenantsRelations = relations(tenants, ({ many }) => ({
  systems: many(systems),
  apiKeys: many(apiKeys),
  events: many(events),
  correlationGroups: many(correlationGroups),
  riskRules: many(riskRules),
  riskAssessments: many(riskAssessments),
  decisionAssessments: many(decisionAssessments),
  decisionPolicies: many(decisionPolicies)
}));

export const systemsRelations = relations(systems, ({ one, many }) => ({
  tenant: one(tenants, { fields: [systems.tenantId], references: [tenants.id] }),
  events: many(events)
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  tenant: one(tenants, { fields: [events.tenantId], references: [tenants.id] }),
  system: one(systems, { fields: [events.systemRecordId], references: [systems.id] }),
  evidence: many(evidence),
  correlationGroupMemberships: many(correlationGroupEvents)
}));

export const evidenceRelations = relations(evidence, ({ one }) => ({
  event: one(events, { fields: [evidence.eventId], references: [events.id] })
}));

export const correlationGroupsRelations = relations(correlationGroups, ({ one, many }) => ({
  tenant: one(tenants, { fields: [correlationGroups.tenantId], references: [tenants.id] }),
  memberships: many(correlationGroupEvents)
}));

export const correlationGroupEventsRelations = relations(correlationGroupEvents, ({ one }) => ({
  group: one(correlationGroups, {
    fields: [correlationGroupEvents.correlationGroupId],
    references: [correlationGroups.id]
  }),
  event: one(events, { fields: [correlationGroupEvents.eventId], references: [events.id] })
}));

export const riskRulesRelations = relations(riskRules, ({ one }) => ({
  tenant: one(tenants, { fields: [riskRules.tenantId], references: [tenants.id] })
}));

export const riskAssessmentsRelations = relations(riskAssessments, ({ one, many }) => ({
  tenant: one(tenants, { fields: [riskAssessments.tenantId], references: [tenants.id] }),
  correlationGroup: one(correlationGroups, {
    fields: [riskAssessments.correlationGroupId],
    references: [correlationGroups.id]
  }),
  evidence: many(riskEvidence),
  history: many(riskHistory),
  annotations: many(riskAnnotations),
  feedback: many(riskFeedback),
  decisions: many(decisionAssessments),
  simulations: many(decisionSimulations)
}));

export const riskEvidenceRelations = relations(riskEvidence, ({ one }) => ({
  risk: one(riskAssessments, { fields: [riskEvidence.riskId], references: [riskAssessments.id] })
}));

export const riskHistoryRelations = relations(riskHistory, ({ one }) => ({
  risk: one(riskAssessments, { fields: [riskHistory.riskId], references: [riskAssessments.id] })
}));

export const riskAnnotationsRelations = relations(riskAnnotations, ({ one }) => ({
  risk: one(riskAssessments, { fields: [riskAnnotations.riskId], references: [riskAssessments.id] }),
  author: one(apiKeys, { fields: [riskAnnotations.authorApiKeyId], references: [apiKeys.id] })
}));

export const riskFeedbackRelations = relations(riskFeedback, ({ one }) => ({
  risk: one(riskAssessments, { fields: [riskFeedback.riskId], references: [riskAssessments.id] }),
  apiKey: one(apiKeys, { fields: [riskFeedback.apiKeyId], references: [apiKeys.id] })
}));

export const decisionAssessmentsRelations = relations(decisionAssessments, ({ one, many }) => ({
  tenant: one(tenants, { fields: [decisionAssessments.tenantId], references: [tenants.id] }),
  riskAssessment: one(riskAssessments, {
    fields: [decisionAssessments.riskAssessmentId],
    references: [riskAssessments.id]
  }),
  options: many(decisionOptions),
  history: many(decisionHistory),
  feedback: many(decisionFeedback),
  simulations: many(decisionSimulations),
  approvals: many(decisionApprovals)
}));

export const decisionOptionsRelations = relations(decisionOptions, ({ one }) => ({
  decision: one(decisionAssessments, { fields: [decisionOptions.decisionId], references: [decisionAssessments.id] }),
  tenant: one(tenants, { fields: [decisionOptions.tenantId], references: [tenants.id] })
}));

export const decisionPoliciesRelations = relations(decisionPolicies, ({ one }) => ({
  tenant: one(tenants, { fields: [decisionPolicies.tenantId], references: [tenants.id] })
}));

export const decisionHistoryRelations = relations(decisionHistory, ({ one }) => ({
  decision: one(decisionAssessments, { fields: [decisionHistory.decisionId], references: [decisionAssessments.id] })
}));

export const decisionFeedbackRelations = relations(decisionFeedback, ({ one }) => ({
  decision: one(decisionAssessments, { fields: [decisionFeedback.decisionId], references: [decisionAssessments.id] }),
  apiKey: one(apiKeys, { fields: [decisionFeedback.apiKeyId], references: [apiKeys.id] })
}));

export const decisionSimulationsRelations = relations(decisionSimulations, ({ one }) => ({
  tenant: one(tenants, { fields: [decisionSimulations.tenantId], references: [tenants.id] }),
  decision: one(decisionAssessments, { fields: [decisionSimulations.decisionId], references: [decisionAssessments.id] }),
  riskAssessment: one(riskAssessments, {
    fields: [decisionSimulations.riskAssessmentId],
    references: [riskAssessments.id]
  })
}));

export const decisionApprovalsRelations = relations(decisionApprovals, ({ one }) => ({
  decision: one(decisionAssessments, { fields: [decisionApprovals.decisionId], references: [decisionAssessments.id] }),
  tenant: one(tenants, { fields: [decisionApprovals.tenantId], references: [tenants.id] }),
  apiKey: one(apiKeys, { fields: [decisionApprovals.apiKeyId], references: [apiKeys.id] })
}));

