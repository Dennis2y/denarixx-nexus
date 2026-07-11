import { pgEnum } from "drizzle-orm/pg-core";
import { NEXUS_SEVERITIES, NEXUS_EVIDENCE_TYPES } from "@denarixx/event-schema";
import { RISK_LEVELS, RISK_STATUSES, RISK_FEEDBACK_TYPES } from "@denarixx/risk-models";

/**
 * DB enums are derived from the same const arrays the Zod schema uses
 * (@denarixx/event-schema, @denarixx/risk-models) so the two can never
 * silently drift apart.
 */
export const nexusSeverityEnum = pgEnum("nexus_severity", NEXUS_SEVERITIES);
export const nexusEvidenceTypeEnum = pgEnum("nexus_evidence_type", NEXUS_EVIDENCE_TYPES);
export const riskLevelEnum = pgEnum("risk_level", RISK_LEVELS);
export const riskStatusEnum = pgEnum("risk_status", RISK_STATUSES);
export const riskFeedbackTypeEnum = pgEnum("risk_feedback_type", RISK_FEEDBACK_TYPES);
export const riskEvidenceKindEnum = pgEnum("risk_evidence_kind", [
  "event",
  "timeline",
  "correlation",
  "sensorValue",
  "previousIncident"
]);
