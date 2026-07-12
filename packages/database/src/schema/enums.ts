import { pgEnum } from "drizzle-orm/pg-core";
import { NEXUS_SEVERITIES, NEXUS_EVIDENCE_TYPES } from "@denarixx/event-schema";
import { RISK_LEVELS, RISK_STATUSES, RISK_FEEDBACK_TYPES } from "@denarixx/risk-models";
import {
  DECISION_STATUSES,
  DECISION_PRIORITIES,
  DECISION_POLICY_EFFECTS,
  DECISION_FEEDBACK_TYPES,
  APPROVAL_STATUSES
} from "@denarixx/decision-models";
import {
  EXPLANATION_SUBJECT_TYPES,
  REASONING_TRACE_TYPES,
  EVIDENCE_SOURCE_TYPES,
  NARRATIVE_AUDIENCES,
  VISUAL_GRAPH_TYPES
} from "@denarixx/explanation-models";
import {
  TRUST_SUBJECT_TYPES,
  TRUST_LEVELS,
  TRUST_DIMENSIONS,
  TRUST_CONFLICT_TYPES,
  TRUST_CONFLICT_SEVERITIES
} from "@denarixx/trust-models";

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

/**
 * Decision Intelligence Engine enums - derived from the same const arrays
 * @denarixx/decision-models exports, following the identical
 * never-drift-apart convention risk_level/risk_status/etc. already use
 * above.
 */
export const decisionStatusEnum = pgEnum("decision_status", DECISION_STATUSES);
export const decisionPriorityEnum = pgEnum("decision_priority", DECISION_PRIORITIES);
export const decisionPolicyEffectEnum = pgEnum("decision_policy_effect", DECISION_POLICY_EFFECTS);
export const decisionFeedbackTypeEnum = pgEnum("decision_feedback_type", DECISION_FEEDBACK_TYPES);
export const decisionApprovalStatusEnum = pgEnum("decision_approval_status", APPROVAL_STATUSES);


/**
 * Explainability Engine enums - derived from the same const arrays
 * @denarixx/explanation-models exports, following the identical
 * never-drift-apart convention every prior phase's enums use above.
 */
export const explanationSubjectTypeEnum = pgEnum("explanation_subject_type", EXPLANATION_SUBJECT_TYPES);
export const reasoningTraceTypeEnum = pgEnum("reasoning_trace_type", REASONING_TRACE_TYPES);
export const evidenceSourceTypeEnum = pgEnum("evidence_source_type", EVIDENCE_SOURCE_TYPES);
export const narrativeAudienceEnum = pgEnum("narrative_audience", NARRATIVE_AUDIENCES);
export const visualGraphTypeEnum = pgEnum("visual_graph_type", VISUAL_GRAPH_TYPES);

/**
 * Trust & Confidence Engine enums - derived from the same const arrays
 * @denarixx/trust-models exports, following the identical
 * never-drift-apart convention every prior phase's enums use above.
 */
export const trustSubjectTypeEnum = pgEnum("trust_subject_type", TRUST_SUBJECT_TYPES);
export const trustLevelEnum = pgEnum("trust_level", TRUST_LEVELS);
export const trustDimensionEnum = pgEnum("trust_dimension", TRUST_DIMENSIONS);
export const trustConflictTypeEnum = pgEnum("trust_conflict_type", TRUST_CONFLICT_TYPES);
export const trustConflictSeverityEnum = pgEnum("trust_conflict_severity", TRUST_CONFLICT_SEVERITIES);
