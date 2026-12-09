import type { Level, ScoreHistory } from "../api/types";
import { formatTime } from "./format";
import { LEVEL_DISPLAY } from "./levels";

export interface ScorePoint {
  time: number; // milliseconds since 1970, for the chart's time axis
  total: number;
  level: Level;
  complete: boolean;
}

/** API points -> chart points, oldest first; points with an unreadable time are skipped. */
export function toScorePoints(history: ScoreHistory): ScorePoint[] {
  return history.points
    .map((point) => ({ ...point, time: Date.parse(point.time) }))
    .filter((point) => !Number.isNaN(point.time))
    .sort((a, b) => a.time - b.time);
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** One paragraph describing the score chart for screen readers. Thresholds come from the API. */
export function describeScoreHistory(history: ScoreHistory, points: ScorePoint[], alertCount: number): string {
  if (points.length === 0) {
    return "Score over time: no points yet.";
  }
  const first = points[0];
  const last = points[points.length - 1];
  const peak = points.reduce((best, point) => (point.total > best.total ? point : best), first);
  const incomplete = points.filter((point) => !point.complete).length;
  const parts = [
    `Score over time: ${plural(points.length, "point")} from ${formatTime(first.time)} to ${formatTime(last.time)}.`,
    `Latest total ${last.total} (${LEVEL_DISPLAY[last.level].text}).`,
    `Highest total ${peak.total} at ${formatTime(peak.time)}.`,
    `Dashed lines mark the Medium threshold (${history.thresholds.medium_min} points) and the High threshold (${history.thresholds.high_min} points).`,
  ];
  if (incomplete > 0) {
    parts.push(`${plural(incomplete, "point")} had missing or stale vitals, so may underestimate risk.`);
  }
  if (alertCount > 0) {
    parts.push(`${plural(alertCount, "alert")} triggered in this period, shown as vertical markers.`);
  }
  if (history.total_points > points.length) {
    parts.push(`Showing the newest ${points.length} of ${history.total_points} points.`);
  }
  return parts.join(" ");
}
