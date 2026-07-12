/**
 * Deterministic, template-driven descriptive text helpers - every string
 * the simulator returns is built from a fixed bucket/template table, not
 * generated or fabricated per-run ("no fake AI" - see the package's own
 * doc comment in index.ts).
 */

/** Buckets a 0-1 "badness" value (e.g. operationalImpact) into a fixed descriptive word. */
export function describeMagnitude(value: number): "minimal" | "low" | "moderate" | "high" | "severe" {
  if (value < 0.1) return "minimal";
  if (value < 0.3) return "low";
  if (value < 0.6) return "moderate";
  if (value < 0.85) return "high";
  return "severe";
}

export function describeDowntime(estimatedDowntimeMinutes: number): string {
  return estimatedDowntimeMinutes > 0
    ? `an estimated ${estimatedDowntimeMinutes} minute(s) of downtime`
    : "no expected downtime";
}
