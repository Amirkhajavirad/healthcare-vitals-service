/**
 * Highest total the backend can produce: 5 scored vitals x at most 3 points each
 * (see "Scoring" in the README). Used ONLY to size the score gauge ring. The level
 * and its thresholds always come from the API (backend/app/config.py).
 */
export const SCORE_MAX = 15;

/** Share of the gauge ring to fill, clamped to 0..1. */
export function gaugeFraction(total: number, max: number = SCORE_MAX): number {
  if (!Number.isFinite(total) || max <= 0) {
    return 0;
  }
  return Math.min(Math.max(total / max, 0), 1);
}
