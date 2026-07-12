export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Exponential time decay: 1.0 at zero elapsed time, 0.5 at
 * `halfLifeMinutes` elapsed, approaching 0 as elapsed time grows - the
 * same deterministic shape @denarixx/risk-scoring's timeDecayFactor
 * already established.
 */
export function timeDecayFactor(occurredAt: string, now: string, halfLifeMinutes: number): number {
  const elapsedMs = new Date(now).getTime() - new Date(occurredAt).getTime();
  const elapsedMinutes = Math.max(0, elapsedMs / 60_000);
  if (halfLifeMinutes <= 0) return elapsedMinutes === 0 ? 1 : 0;
  return clamp01(Math.pow(0.5, elapsedMinutes / halfLifeMinutes));
}
