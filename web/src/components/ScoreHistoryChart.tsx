import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Alert, ScoreHistory } from "../api/types";
import { alertMarkers, alertsByTime } from "../lib/alerts";
import { formatShortTime, formatTime } from "../lib/format";
import { LEVEL_DISPLAY } from "../lib/levels";
import { describeScoreHistory, toScorePoints, type ScorePoint } from "../lib/scoreHistory";

function ScoreTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: unknown }[] }) {
  const point = payload?.[0]?.payload as ScorePoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="chart-tooltip">
      <p className="chart-tooltip-time">{formatTime(point.time)}</p>
      <p>
        Total <strong>{point.total}</strong> · <span aria-hidden="true">{LEVEL_DISPLAY[point.level].symbol}</span>{" "}
        {LEVEL_DISPLAY[point.level].text}
      </p>
      {!point.complete && <p className="muted">Incomplete: some vitals missing or stale</p>}
    </div>
  );
}

/**
 * The deterioration score "as of" each reading time, as a step line (the score only
 * changes when a new reading arrives). Threshold lines and the y-axis maximum come
 * from the API, never from constants in the frontend.
 */
export function ScoreHistoryChart({ history, alerts = [] }: { history: ScoreHistory; alerts?: readonly Alert[] }) {
  const points = toScorePoints(history);
  const { medium_min: mediumMin, high_min: highMin } = history.thresholds;

  if (points.length === 0) {
    return <p className="state">No score history yet.</p>;
  }

  const markers = alertMarkers(alerts, points);
  const alertsAt = alertsByTime(markers);

  return (
    <figure className="card chart" aria-labelledby="score-history-heading">
      <div className="chart-head">
        <h3 id="score-history-heading">Total score after each reading</h3>
        <span className="chart-latest">
          {points.length} points
          {history.total_points > points.length && ` (newest of ${history.total_points})`}
        </span>
      </div>
      <div role="img" aria-label={describeScoreHistory(history, points, markers.length)}>
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={points} margin={{ top: 18, right: 12, bottom: 4, left: -8 }}>
            <defs>
              <linearGradient id="fill-score-history" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
              </linearGradient>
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
            <YAxis
              domain={[0, history.max_total]}
              allowDecimals={false}
              width={40}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              content={(props) => (
                <ScoreTooltip
                  active={props.active}
                  payload={props.payload as readonly { payload?: unknown }[] | undefined}
                />
              )}
              cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }}
            />
            <ReferenceLine
              y={mediumMin}
              stroke="var(--risk-medium)"
              strokeDasharray="6 4"
              label={{
                value: `${LEVEL_DISPLAY.medium.symbol} Medium ≥ ${mediumMin}`,
                position: "insideTopLeft",
                fill: "var(--risk-medium-fg)",
                fontSize: 11,
              }}
            />
            <ReferenceLine
              y={highMin}
              stroke="var(--risk-high)"
              strokeDasharray="6 4"
              label={{
                value: `${LEVEL_DISPLAY.high.symbol} High ≥ ${highMin}`,
                position: "insideTopLeft",
                fill: "var(--risk-high-fg)",
                fontSize: 11,
              }}
            />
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
            <Area
              type="stepAfter"
              dataKey="total"
              name="Total score"
              stroke="var(--chart-1)"
              strokeWidth={2}
              fill="url(#fill-score-history)"
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="chart-alert-key">
        Dashed lines: <span className="threshold-key-medium">{LEVEL_DISPLAY.medium.symbol} Medium from {mediumMin} points</span>,{" "}
        <span className="threshold-key-high">{LEVEL_DISPLAY.high.symbol} High from {highMin} points</span>.
        {markers.length > 0 &&
          ` Alert markers: ${markers
            .map((marker) => `${LEVEL_DISPLAY[marker.alert.level].symbol} ${LEVEL_DISPLAY[marker.alert.level].text} at ${formatShortTime(marker.time)}`)
            .join(", ")}.`}
      </p>
      <details>
        <summary>View score history as a table</summary>
        <div className="table-wrap scroll" tabIndex={0} role="region" aria-label="Score history data table">
          <table>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Total</th>
                <th scope="col">Level</th>
                <th scope="col">Complete</th>
                {markers.length > 0 && <th scope="col">Alert triggered</th>}
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.time}>
                  <th scope="row">{formatTime(point.time)}</th>
                  <td>{point.total}</td>
                  <td>{LEVEL_DISPLAY[point.level].text}</td>
                  <td>{point.complete ? "Yes" : "No (may underestimate risk)"}</td>
                  {markers.length > 0 && (
                    <td>
                      {(alertsAt.get(point.time) ?? [])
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
