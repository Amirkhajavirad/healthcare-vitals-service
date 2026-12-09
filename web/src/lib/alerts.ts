import type { Alert } from "../api/types";

export interface AlertMarker {
  time: number;
  alert: Alert;
}

/** Alerts whose trigger time falls inside a chart's time range, oldest first. */
export function alertMarkers(alerts: readonly Alert[], points: readonly { time: number }[]): AlertMarker[] {
  if (points.length === 0) return [];
  const first = points[0].time;
  const last = points[points.length - 1].time;
  return alerts
    .map((alert) => ({ time: Date.parse(alert.triggered_at), alert }))
    .filter((marker) => !Number.isNaN(marker.time) && marker.time >= first && marker.time <= last)
    .sort((a, b) => a.time - b.time);
}

/** Group markers by time, for the "alert triggered" column of a data table. */
export function alertsByTime(markers: readonly AlertMarker[]): Map<number, Alert[]> {
  const byTime = new Map<number, Alert[]>();
  for (const marker of markers) {
    byTime.set(marker.time, [...(byTime.get(marker.time) ?? []), marker.alert]);
  }
  return byTime;
}
