import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Alert } from "../api/types";
import type { ChartDefinition, ChartPoint } from "../lib/fhir";
import { formatShortTime, formatTime } from "../lib/format";
import { LEVEL_DISPLAY } from "../lib/levels";
import { formatReading } from "../lib/trend";

// Colours come from the theme's CSS variables, so the charts follow the theme toggle.
const COLORS = ["var(--chart-1)", "var(--chart-2)"];

interface Marker {
  time: number;
  alert: Alert;
}

/** Alerts whose trigger time falls inside the chart's time range, oldest first. */
export function alertMarkers(alerts: readonly Alert[], points: readonly ChartPoint[]): Marker[] {
  if (points.length === 0) return [];
  const first = points[0].time;
  const last = points[points.length - 1].time;
  return alerts
    .map((alert) => ({ time: Date.parse(alert.triggered_at), alert }))
    .filter((marker) => !Number.isNaN(marker.time) && marker.time >= first && marker.time <= last)
    .sort((a, b) => a.time - b.time);
}

function describe(chart: ChartDefinition, points: ChartPoint[], markers: Marker[]): string {
  const last = points[points.length - 1];
  const latest = chart.lines
    .map((line) => `${line.label} ${last[line.key] ?? "n/a"} ${chart.unit}`)
    .join(", ");
  const alertText =
    markers.length === 0
      ? ""
      : ` ${markers.length} alert${markers.length === 1 ? "" : "s"} triggered in this period, shown as vertical markers.`;
  return `${chart.title} over time: ${points.length} readings from ${formatTime(points[0].time)} to ${formatTime(last.time)}. Latest: ${latest}.${alertText}`;
}

interface TooltipEntry {
  name?: unknown;
  value?: unknown;
  dataKey?: unknown;
}

function ChartTooltip({
  active,
  payload,
  label,
  unit,
}: {
  active?: boolean;
  payload?: readonly TooltipEntry[];
  label?: unknown;
  unit: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="chart-tooltip">
      <p className="chart-tooltip-time">{formatTime(Number(label))}</p>
      {payload.map((entry) => (
        <p key={String(entry.dataKey)}>
          {String(entry.name)}: <strong>{typeof entry.value === "number" ? formatReading(entry.value) : "—"}</strong>{" "}
          {unit}
        </p>
      ))}
    </div>
  );
}

export function VitalChart({
  chart,
  points,
  alerts = [],
}: {
  chart: ChartDefinition;
  points: ChartPoint[];
  alerts?: readonly Alert[];
}) {
  const headingId = `chart-${chart.id}`;

  if (points.length === 0) {
    return (
      <figure className="card chart">
        <h3 id={headingId}>
          {chart.title} ({chart.unit})
        </h3>
        <p className="muted">No readings for this vital.</p>
      </figure>
    );
  }

  const markers = alertMarkers(alerts, points);
  const last = points[points.length - 1];
  const latestText = chart.lines
    .map((line) => {
      const value = last[line.key];
      return value === undefined ? "—" : formatReading(value);
    })
    .join("/");
  const alertsByTime = new Map<number, Alert[]>();
  for (const marker of markers) {
    alertsByTime.set(marker.time, [...(alertsByTime.get(marker.time) ?? []), marker.alert]);
  }

  return (
    <figure className="card chart" aria-labelledby={headingId}>
      <div className="chart-head">
        <h3 id={headingId}>
          {chart.title} ({chart.unit})
        </h3>
        <span className="chart-latest">
          Latest {latestText} {chart.unit}
        </span>
      </div>
      {/* The picture is described in one sentence; the exact numbers are in the table below. */}
      <div role="img" aria-label={describe(chart, points, markers)}>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={points} margin={{ top: 18, right: 12, bottom: 4, left: -8 }}>
            <defs>
              {chart.lines.map((line, index) => (
                <linearGradient key={line.key} id={`fill-${chart.id}-${line.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLORS[index % COLORS.length]} stopOpacity={index === 0 ? 0.32 : 0.14} />
                  <stop offset="100%" stopColor={COLORS[index % COLORS.length]} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={formatShortTime}
              minTickGap={32}
              axisLine={false}
              tickLine={false}
            />
            <YAxis domain={["auto", "auto"]} width={48} axisLine={false} tickLine={false} />
            <Tooltip
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  payload={props.payload as readonly TooltipEntry[] | undefined}
                  label={props.label}
                  unit={chart.unit}
                />
              )}
              cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }}
            />
            {chart.lines.length > 1 && (
              <Legend formatter={(value) => <span style={{ color: "var(--text)" }}>{String(value)}</span>} />
            )}
            {markers.map((marker) => (
              <ReferenceLine
                key={marker.alert.id}
                x={marker.time}
                stroke="var(--chart-alert)"
                strokeDasharray="2 3"
                label={{
                  value: LEVEL_DISPLAY[marker.alert.level].symbol,
                  position: "top",
                  fill: "var(--chart-alert)",
                  fontSize: 12,
                }}
              />
            ))}
            {chart.lines.map((line, index) => (
              <Area
                key={line.key}
                type="monotone"
                dataKey={line.key}
                name={line.label}
                stroke={COLORS[index % COLORS.length]}
                strokeWidth={2}
                strokeDasharray={line.dashed ? "6 4" : undefined}
                fill={`url(#fill-${chart.id}-${line.key})`}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {markers.length > 0 && (
        <p className="chart-alert-key">
          <span aria-hidden="true">┆</span> Alert markers:{" "}
          {markers
            .map((marker) => `${LEVEL_DISPLAY[marker.alert.level].symbol} ${LEVEL_DISPLAY[marker.alert.level].text} at ${formatShortTime(marker.time)}`)
            .join(", ")}
        </p>
      )}
      <details>
        <summary>View {chart.title.toLowerCase()} data as a table</summary>
        <div className="table-wrap scroll" tabIndex={0} role="region" aria-label={`${chart.title} data table`}>
          <table>
            <thead>
              <tr>
                <th scope="col">Time</th>
                {chart.lines.map((line) => (
                  <th key={line.key} scope="col">
                    {line.label} ({chart.unit})
                  </th>
                ))}
                {markers.length > 0 && <th scope="col">Alert triggered</th>}
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.time}>
                  <th scope="row">{formatTime(point.time)}</th>
                  {chart.lines.map((line) => (
                    <td key={line.key}>{point[line.key] ?? "—"}</td>
                  ))}
                  {markers.length > 0 && (
                    <td>
                      {(alertsByTime.get(point.time) ?? [])
                        .map((alert) => `${LEVEL_DISPLAY[alert.level].text} (score ${alert.score})`)
                        .join(", ")}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
