export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Linear normalization: 0 at count=0, 1 at count>=cap. Deterministic, no randomness. */
export function normalizeCount(count: number, cap: number): number {
  if (cap <= 0) return 0;
  return clamp01(count / cap);
}

/**
 * Exponential time decay: 1.0 at zero elapsed time, 0.5 at `halfLifeMinutes`
 * elapsed, approaching 0 as elapsed time grows - a strictly deterministic
 * function of two timestamps and a configured half-life, never a
 * statistical estimate.
 */
export function timeDecayFactor(occurredAt: string, now: string, halfLifeMinutes: number): number {
  const elapsedMs = new Date(now).getTime() - new Date(occurredAt).getTime();
  const elapsedMinutes = Math.max(0, elapsedMs / 60_000);
  if (halfLifeMinutes <= 0) return elapsedMinutes === 0 ? 1 : 0;
  return clamp01(Math.pow(0.5, elapsedMinutes / halfLifeMinutes));
}

export function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}
