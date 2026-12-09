import type { Level } from "../api/types";
import { LEVEL_DISPLAY } from "../lib/levels";
import { SCORE_MAX, gaugeFraction } from "../lib/score";

const RADIUS = 50;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Text alternative for the gauge, e.g. "Score 8 out of a possible 15. Risk level: High." */
export function describeGauge(total: number, level: Level, max: number = SCORE_MAX): string {
  return `Score ${total} out of a possible ${max}. Risk level: ${LEVEL_DISPLAY[level].text}.`;
}

/** A ring that fills with the score. The level colour comes with the level badge's text next to it. */
export function ScoreGauge({ total, level }: { total: number; level: Level }) {
  const offset = CIRCUMFERENCE * (1 - gaugeFraction(total));
  return (
    <div className="gauge">
      <svg viewBox="0 0 120 120" role="img" aria-label={describeGauge(total, level)}>
        <circle className="gauge-track" cx="60" cy="60" r={RADIUS} fill="none" strokeWidth="10" />
        <circle
          className={`gauge-value level-${level}`}
          cx="60"
          cy="60"
          r={RADIUS}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          transform="rotate(-90 60 60)"
        />
        <text className="gauge-total" x="60" y="62" textAnchor="middle" dominantBaseline="middle" aria-hidden="true">
          {total}
        </text>
        <text className="gauge-max" x="60" y="86" textAnchor="middle" aria-hidden="true">
          of {SCORE_MAX}
        </text>
      </svg>
    </div>
  );
}
