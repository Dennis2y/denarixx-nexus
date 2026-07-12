export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Linear normalization: 0 at count=0, 1 at count>=cap. Deterministic, no randomness - the same convention @denarixx/risk-scoring's normalizeCount established. */
export function normalizeCount(count: number, cap: number): number {
  if (cap <= 0) return 0;
  return clamp01(count / cap);
}
