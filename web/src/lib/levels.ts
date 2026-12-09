import type { Level } from "../api/types";

/** Display order: highest risk first. */
export const LEVELS: readonly Level[] = ["high", "medium", "low", "unknown"];

// Colour is never the only signal: every level also has a text label and a symbol.
export const LEVEL_DISPLAY: Record<Level, { text: string; symbol: string }> = {
  high: { text: "High", symbol: "▲" },
  medium: { text: "Medium", symbol: "◆" },
  low: { text: "Low", symbol: "●" },
  unknown: { text: "Unknown", symbol: "?" },
};

/**
 * Order of levels for sorting, matching the API's own ordering of GET /patients.
 * This is an ordering of level NAMES only; the score thresholds that decide a
 * patient's level live in backend/app/config.py and are never repeated here.
 */
export const LEVEL_RANK: Record<Level, number> = { high: 3, medium: 2, low: 1, unknown: 0 };
