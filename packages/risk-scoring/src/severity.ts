import { NEXUS_SEVERITIES, type NexusSeverity } from "@denarixx/event-schema";

/** 0 (info) to 1 (critical), evenly spaced across the 5 defined severities. */
export function normalizeSeverity(severity: NexusSeverity): number {
  const rank = NEXUS_SEVERITIES.indexOf(severity);
  return rank / (NEXUS_SEVERITIES.length - 1);
}
