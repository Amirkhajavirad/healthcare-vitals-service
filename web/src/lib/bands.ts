import type { ScoreBand, ScoredVitalConfig, ScoringConfig } from "../api/types";
import { SYSTOLIC, type ChartDefinition, type ChartPoint } from "./fhir";

/**
 * The scored vital a chart shows, matched by LOINC code (no hard-coded mapping).
 * null when the chart's vital is not scored or the config is not loaded.
 */
export function vitalForChart(config: ScoringConfig | null, chart: ChartDefinition): ScoredVitalConfig | null {
  return config?.vitals.find((vital) => vital.code === chart.code) ?? null;
}

/** Which value of a multi-value chart the bands apply to, e.g. "systolic"; null for single values. */
export function scoredPart(vital: ScoredVitalConfig): string | null {
  if (vital.scored_component === null) return null;
  return vital.scored_component === SYSTOLIC ? "systolic" : `component ${vital.scored_component}`;
}

export const bandLabel = (points: number) => `+${points}`;

/** The tint of a band grows with its points but never passes this, so its label stays readable. */
export const BAND_MAX_OPACITY = 0.15;
export const bandOpacity = (points: number) => Math.min(0.05 * Math.max(points, 0), BAND_MAX_OPACITY);

/** One band in words, e.g. "41 to below 51 /min: +1". Bands are half-open [lower, upper). */
export function describeBand(band: ScoreBand, unit: string): string {
  let range: string;
  if (band.lower === null && band.upper === null) range = "any value";
  else if (band.lower === null) range = `below ${band.upper} ${unit}`;
  else if (band.upper === null) range = `${band.lower} ${unit} or more`;
  else range = `${band.lower} to below ${band.upper} ${unit}`;
  return `${range}: ${bandLabel(band.points)}`;
}

/** All bands of a vital as one sentence, for the chart's text alternative. */
export function describeBands(vital: ScoredVitalConfig, unit: string): string {
  const part = scoredPart(vital);
  const applies = part ? ` (apply to the ${part} value only)` : "";
  return `Score bands${applies}: ${vital.bands.map((band) => describeBand(band, unit)).join("; ")}.`;
}

/** The y-axis range for a chart: the data range plus padding, on whole numbers. */
export function yRange(points: readonly ChartPoint[], keys: readonly ("value" | "systolic" | "diastolic")[]): [number, number] {
  const values = points.flatMap((point) => keys.map((key) => point[key]).filter((v): v is number => v !== undefined));
  if (values.length === 0) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.1, 1);
  return [Math.floor(min - pad), Math.ceil(max + pad)];
}

export interface VisibleBand {
  y1: number;
  y2: number;
  points: number;
}

/**
 * Smallest share of the y-range a band must cover to carry its "+N" label on the chart. A thinner
 * band (e.g. one clipped to a sliver at the chart edge) would stack its label on its neighbour's.
 * It is still shaded and still listed in the text under the chart.
 */
export const MIN_LABEL_SHARE = 0.07;
export function bandHasLabelRoom(band: VisibleBand, [low, high]: [number, number]): boolean {
  return high > low && (band.y2 - band.y1) / (high - low) >= MIN_LABEL_SHARE;
}

/** Bands that score points, clipped to the visible y-range; bands outside it are left out. */
export function visibleBands(bands: readonly ScoreBand[], [low, high]: [number, number]): VisibleBand[] {
  return bands
    .filter((band) => band.points > 0)
    .map((band) => ({
      y1: Math.max(band.lower ?? -Infinity, low),
      y2: Math.min(band.upper ?? Infinity, high),
      points: band.points,
    }))
    .filter((band) => band.y1 < band.y2);
}
