import { z } from "zod";

/** Ordered from least to most severe - used by risk escalation logic (Phase 3). */
export const NEXUS_SEVERITIES = ["info", "low", "medium", "high", "critical"] as const;

export const nexusSeveritySchema = z.enum(NEXUS_SEVERITIES);

export type NexusSeverity = z.infer<typeof nexusSeveritySchema>;
