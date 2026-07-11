import { pgEnum } from "drizzle-orm/pg-core";
import { NEXUS_SEVERITIES, NEXUS_EVIDENCE_TYPES } from "@denarixx/event-schema";

/**
 * DB enums are derived from the same const arrays the Zod schema uses
 * (@denarixx/event-schema) so the two can never silently drift apart.
 */
export const nexusSeverityEnum = pgEnum("nexus_severity", NEXUS_SEVERITIES);
export const nexusEvidenceTypeEnum = pgEnum("nexus_evidence_type", NEXUS_EVIDENCE_TYPES);
