import type { FhirObservation } from "../api/types";
import { CHARTS, toChartPoints, type ChartPoint } from "./fhir";

export type TrendDirection = "up" | "down" | "flat";

export const TREND_SYMBOL: Record<TrendDirection, string> = { up: "↑", down: "↓", flat: "→" };

/**
 * Direction of the latest reading compared with the previous one. Values are
 * compared at 3 decimals (the precision the database stores). null when there
 * is no previous reading. "up"/"down" describe the number only, not whether
 * that is good or bad for the patient.
 */
export function trendDirection(previous: number | null | undefined, latest: number): TrendDirection | null {
  if (previous === null || previous === undefined || !Number.isFinite(previous) || !Number.isFinite(latest)) {
    return null;
  }
  const diff = Math.round(latest * 1000) - Math.round(previous * 1000);
  if (diff > 0) return "up";
  if (diff < 0) return "down";
  return "flat";
}

/** Text alternative for the trend arrow, e.g. "up from 88 /min". */
export function describeTrend(direction: TrendDirection | null, previousText: string | null, unit: string): string {
  if (direction === null || previousText === null) {
    return "no earlier reading to compare";
  }
  const from = `${previousText} ${unit}`;
  if (direction === "flat") return `unchanged from ${from}`;
  return `${direction} from ${from}`;
}

/** How much older a reading is than the patient's newest reading, e.g. "2 h 30 min". */
export function formatAge(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "0 min";
  }
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours < 48) return restMinutes === 0 ? `${hours} h` : `${hours} h ${restMinutes} min`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours === 0 ? `${days} d` : `${days} d ${restHours} h`;
}

/** Display a reading with at most one decimal (the data table keeps the stored value). */
export function formatReading(value: number): string {
  return String(Math.round(value * 10) / 10);
}

export interface VitalTile {
  id: string;
  label: string;
  unit: string;
  latestText: string;
  latestTime: number;
  /** Milliseconds between this reading and the patient's newest reading of any vital. */
  ageMs: number;
  direction: TrendDirection | null;
  previousText: string | null;
  /** What the trend is computed on (blood pressure: systolic). */
  trendBasis: string | null;
}

function valueText(point: ChartPoint, isBp: boolean): string | null {
  if (isBp) {
    return point.systolic !== undefined && point.diastolic !== undefined
      ? `${formatReading(point.systolic)}/${formatReading(point.diastolic)}`
      : null;
  }
  return point.value !== undefined ? formatReading(point.value) : null;
}

/** Latest value, trend and age for each of the five vitals that has at least one reading. */
export function buildVitalTiles(observations: readonly FhirObservation[]): VitalTile[] {
  const series = CHARTS.map((chart) => ({ chart, points: toChartPoints([...observations], chart) }));
  const newest = Math.max(
    ...series.flatMap(({ points }) => (points.length ? [points[points.length - 1].time] : [])),
  );
  const tiles: VitalTile[] = [];
  for (const { chart, points } of series) {
    if (points.length === 0) continue;
    const isBp = chart.lines.length > 1;
    const key = isBp ? "systolic" : "value";
    const latest = points[points.length - 1];
    const previous = points.length > 1 ? points[points.length - 2] : null;
    const latestText = valueText(latest, isBp);
    const latestValue = latest[key];
    if (latestText === null || latestValue === undefined) continue;
    const previousValue = previous ? previous[key] : undefined;
    tiles.push({
      id: chart.id,
      label: chart.title,
      unit: chart.unit,
      latestText,
      latestTime: latest.time,
      ageMs: newest - latest.time,
      direction: trendDirection(previousValue, latestValue),
      previousText: previousValue === undefined ? null : formatReading(previousValue),
      trendBasis: isBp ? "systolic" : null,
    });
  }
  return tiles;
}
