import type { Score } from "../api/types";
import { formatTime } from "../lib/format";
import { RiskBadge } from "./RiskBadge";

const UNITS: Record<string, string> = {
  respiratory_rate: "/min",
  oxygen_saturation: "%",
  systolic_bp: "mmHg",
  heart_rate: "/min",
  temperature: "°C",
};

const STATUS_TEXT = {
  scored: "Scored",
  missing: "Missing, not scored",
  stale: "Too old, not scored",
} as const;

export function ScoreBreakdown({ score }: { score: Score }) {
  return (
    <section aria-labelledby="score-heading">
      <h2 id="score-heading">Current score</h2>
      <p className="score-line">
        <strong className="score-total">{score.total}</strong> points <RiskBadge level={score.level} />
        {score.as_of && <span className="muted"> as of {formatTime(score.as_of)}</span>}
      </p>
      {!score.complete && (
        <p className="warning" role="note">
          Some vitals are missing or too old to count, so this total may underestimate risk.
        </p>
      )}
      <div className="table-wrap">
        <table>
          <caption>Points contributed by each vital</caption>
          <thead>
            <tr>
              <th scope="col">Vital</th>
              <th scope="col">Latest value</th>
              <th scope="col">Points</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {score.components.map((component) => (
              <tr key={component.key}>
                <th scope="row">{component.name}</th>
                <td>
                  {component.value === null
                    ? "—"
                    : `${component.value} ${UNITS[component.key] ?? ""}`.trim()}
                </td>
                <td>{component.points === null ? "—" : component.points}</td>
                <td>{STATUS_TEXT[component.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
