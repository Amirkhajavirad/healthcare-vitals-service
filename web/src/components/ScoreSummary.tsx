import type { Score } from "../api/types";
import { formatTime } from "../lib/format";
import { RiskBadge } from "./RiskBadge";
import { ScoreGauge } from "./ScoreGauge";

/**
 * Page header for a patient: score gauge, level badge, data time and the incompleteness
 * warning. `maxTotal` comes from the score-history response (null until it has loaded).
 */
export function ScoreSummary({ score, maxTotal }: { score: Score; maxTotal: number | null }) {
  const scored = score.components.filter((component) => component.status === "scored").length;
  return (
    <section className="card hero" aria-labelledby="score-heading">
      <ScoreGauge total={score.total} level={score.level} max={maxTotal} />
      <div className="hero-body">
        <h2 id="score-heading">Current score</h2>
        <p className="hero-score">
          <span>
            <strong className="tabular">{score.total}</strong> points
          </span>
          <RiskBadge level={score.level} />
        </p>
        <p className="hero-meta">
          {scored} of {score.components.length} vitals scored
          {score.as_of && <> · newest reading {formatTime(score.as_of)}</>}
        </p>
        {!score.complete && (
          <p className="warning" role="note">
            <span aria-hidden="true">⚠ </span>
            Some vitals are missing or too old to count, so this total may underestimate risk.
          </p>
        )}
      </div>
    </section>
  );
}
