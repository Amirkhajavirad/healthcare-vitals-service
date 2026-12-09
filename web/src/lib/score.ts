/**
 * Share of the gauge ring to fill, clamped to 0..1. `max` is the highest possible
 * total, which the API returns (score-history `max_total`); the frontend keeps no
 * copy of any scoring number.
 */
export function gaugeFraction(total: number, max: number): number {
  if (!Number.isFinite(total) || !Number.isFinite(max) || max <= 0) {
    return 0;
  }
  return Math.min(Math.max(total / max, 0), 1);
}
