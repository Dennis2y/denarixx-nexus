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
import { explanations } from "./explanations.js";
import { reasoningSteps } from "./reasoningSteps.js";
import { evidenceLinks } from "./evidenceLinks.js";
import { ruleMatches } from "./ruleMatches.js";
import { policyMatches } from "./policyMatches.js";
import { decisionTraces } from "./decisionTraces.js";
import { riskTraces } from "./riskTraces.js";
import { trustAssessments } from "./trustAssessments.js";
import { trustFactors } from "./trustFactors.js";
import { trustConflicts } from "./trustConflicts.js";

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
  simulations: many(decisionSimulations),
  explanations: many(explanations),
  riskTraces: many(riskTraces)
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
  approvals: many(decisionApprovals),
  explanations: many(explanations),
  decisionTraces: many(decisionTraces)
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


export const explanationsRelations = relations(explanations, ({ one, many }) => ({
  tenant: one(tenants, { fields: [explanations.tenantId], references: [tenants.id] }),
  riskAssessment: one(riskAssessments, {
    fields: [explanations.riskAssessmentId],
    references: [riskAssessments.id]
  }),
  decisionAssessment: one(decisionAssessments, {
    fields: [explanations.decisionAssessmentId],
    references: [decisionAssessments.id]
  }),
  reasoningSteps: many(reasoningSteps),
  evidenceLinks: many(evidenceLinks),
  ruleMatches: many(ruleMatches),
  policyMatches: many(policyMatches),
  decisionTraces: many(decisionTraces),
  riskTraces: many(riskTraces)
}));

export const reasoningStepsRelations = relations(reasoningSteps, ({ one, many }) => ({
  explanation: one(explanations, { fields: [reasoningSteps.explanationId], references: [explanations.id] }),
  tenant: one(tenants, { fields: [reasoningSteps.tenantId], references: [tenants.id] }),
  evidenceLinks: many(evidenceLinks)
}));

export const evidenceLinksRelations = relations(evidenceLinks, ({ one }) => ({
  explanation: one(explanations, { fields: [evidenceLinks.explanationId], references: [explanations.id] }),
  tenant: one(tenants, { fields: [evidenceLinks.tenantId], references: [tenants.id] }),
  reasoningStep: one(reasoningSteps, { fields: [evidenceLinks.reasoningStepId], references: [reasoningSteps.id] })
}));

export const ruleMatchesRelations = relations(ruleMatches, ({ one }) => ({
  explanation: one(explanations, { fields: [ruleMatches.explanationId], references: [explanations.id] }),
  tenant: one(tenants, { fields: [ruleMatches.tenantId], references: [tenants.id] }),
  rule: one(riskRules, { fields: [ruleMatches.ruleId], references: [riskRules.id] })
}));

export const policyMatchesRelations = relations(policyMatches, ({ one }) => ({
  explanation: one(explanations, { fields: [policyMatches.explanationId], references: [explanations.id] }),
  tenant: one(tenants, { fields: [policyMatches.tenantId], references: [tenants.id] }),
  policy: one(decisionPolicies, { fields: [policyMatches.policyId], references: [decisionPolicies.id] })
}));

export const decisionTracesRelations = relations(decisionTraces, ({ one }) => ({
  explanation: one(explanations, { fields: [decisionTraces.explanationId], references: [explanations.id] }),
  tenant: one(tenants, { fields: [decisionTraces.tenantId], references: [tenants.id] }),
  decisionAssessment: one(decisionAssessments, {
    fields: [decisionTraces.decisionAssessmentId],
    references: [decisionAssessments.id]
  })
}));

export const riskTracesRelations = relations(riskTraces, ({ one }) => ({
  explanation: one(explanations, { fields: [riskTraces.explanationId], references: [explanations.id] }),
  tenant: one(tenants, { fields: [riskTraces.tenantId], references: [tenants.id] }),
  riskAssessment: one(riskAssessments, { fields: [riskTraces.riskAssessmentId], references: [riskAssessments.id] })
}));

export const trustAssessmentsRelations = relations(trustAssessments, ({ one, many }) => ({
  tenant: one(tenants, { fields: [trustAssessments.tenantId], references: [tenants.id] }),
  riskAssessment: one(riskAssessments, {
    fields: [trustAssessments.riskAssessmentId],
    references: [riskAssessments.id]
  }),
  decisionAssessment: one(decisionAssessments, {
    fields: [trustAssessments.decisionAssessmentId],
    references: [decisionAssessments.id]
  }),
  factors: many(trustFactors),
  conflicts: many(trustConflicts)
}));

export const trustFactorsRelations = relations(trustFactors, ({ one }) => ({
  trustAssessment: one(trustAssessments, {
    fields: [trustFactors.trustAssessmentId],
    references: [trustAssessments.id]
  }),
  tenant: one(tenants, { fields: [trustFactors.tenantId], references: [tenants.id] })
}));

export const trustConflictsRelations = relations(trustConflicts, ({ one }) => ({
  trustAssessment: one(trustAssessments, {
    fields: [trustConflicts.trustAssessmentId],
    references: [trustAssessments.id]
  }),
  tenant: one(tenants, { fields: [trustConflicts.tenantId], references: [tenants.id] })
}));
