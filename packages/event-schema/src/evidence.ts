import { z } from "zod";
import { isoTimestampSchema } from "./timestamp.js";

/**
 * What kind of thing this evidence item is. Every risk/trust/explanation
 * conclusion in later phases points back to one or more evidence items of
 * these types - keep this list append-only (new types are additive, never
 * renamed) since evidence is durable/historical once stored.
 */
export const NEXUS_EVIDENCE_TYPES = [
  "log",
  "metric",
  "sensor",
  "document",
  "code_change",
  "human_report",
  "external_reference"
] as const;

export const nexusEvidenceSchema = z
  .object({
    id: z.string().min(1, "evidence id is required"),
    type: z.enum(NEXUS_EVIDENCE_TYPES),
    source: z.string().min(1, "evidence source is required"),
    summary: z.string().min(1, "evidence summary is required").max(2000),
    value: z.unknown().optional(),
    timestamp: isoTimestampSchema,
    reliabilityScore: z
      .number()
      .min(0, "reliabilityScore must be between 0 and 1")
      .max(1, "reliabilityScore must be between 0 and 1"),
    metadata: z.record(z.unknown()).optional()
  })
  .strict();

export type NexusEvidence = z.infer<typeof nexusEvidenceSchema>;
