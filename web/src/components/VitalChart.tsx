import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartDefinition, ChartPoint } from "../lib/fhir";
import { formatShortTime, formatTime } from "../lib/format";

const COLORS = ["#175cd3", "#b54708"];

function describe(chart: ChartDefinition, points: ChartPoint[]): string {
  const last = points[points.length - 1];
  const latest = chart.lines
    .map((line) => `${line.label} ${last[line.key] ?? "n/a"} ${chart.unit}`)
    .join(", ");
  return `${chart.title} over time: ${points.length} readings from ${formatTime(points[0].time)} to ${formatTime(last.time)}. Latest: ${latest}.`;
}

export function VitalChart({ chart, points }: { chart: ChartDefinition; points: ChartPoint[] }) {
  const headingId = `chart-${chart.id}`;

  if (points.length === 0) {
    return (
      <figure className="chart">
        <h3 id={headingId}>
          {chart.title} ({chart.unit})
        </h3>
        <p className="muted">No readings for this vital.</p>
      </figure>
    );
  }

  return (
    <figure className="chart" aria-labelledby={headingId}>
      <h3 id={headingId}>
        {chart.title} ({chart.unit})
      </h3>
      {/* The picture is described in one sentence; the exact numbers are in the table below. */}
      <div role="img" aria-label={describe(chart, points)}>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={points} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={formatShortTime}
              minTickGap={32}
            />
            <YAxis domain={["auto", "auto"]} width={48} />
            <Tooltip labelFormatter={(label) => formatTime(Number(label))} />
            {chart.lines.length > 1 && <Legend />}
            {chart.lines.map((line, index) => (
              <Line
                key={line.key}
                type="monotone"
                dataKey={line.key}
                name={line.label}
                stroke={COLORS[index % COLORS.length]}
                strokeWidth={2}
                strokeDasharray={line.dashed ? "6 4" : undefined}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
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
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.time}>
                  <th scope="row">{formatTime(point.time)}</th>
                  {chart.lines.map((line) => (
                    <td key={line.key}>{point[line.key] ?? "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
