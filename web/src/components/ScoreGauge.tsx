import type { Level } from "../api/types";
import { LEVEL_DISPLAY } from "../lib/levels";
import { gaugeFraction } from "../lib/score";

const RADIUS = 50;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Text alternative for the gauge: "Score <total> out of a possible <max>. Risk level: <level>." */
export function describeGauge(total: number, level: Level, max: number | null): string {
  const outOf = max === null ? "" : ` out of a possible ${max}`;
  return `Score ${total}${outOf}. Risk level: ${LEVEL_DISPLAY[level].text}.`;
}

/**
 * A ring that fills with the score. `max` (the highest possible total) comes from
 * the API; while it is unknown the ring shows only the number, without a fill.
 * The level colour always comes with the level badge's text next to it.
 */
export function ScoreGauge({ total, level, max }: { total: number; level: Level; max: number | null }) {
  const offset = max === null ? CIRCUMFERENCE : CIRCUMFERENCE * (1 - gaugeFraction(total, max));
  return (
    <div className="gauge">
      <svg viewBox="0 0 120 120" role="img" aria-label={describeGauge(total, level, max)}>
        <circle className="gauge-track" cx="60" cy="60" r={RADIUS} fill="none" strokeWidth="10" />
        {max !== null && (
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
        )}
        <text className="gauge-total" x="60" y="62" textAnchor="middle" dominantBaseline="middle" aria-hidden="true">
          {total}
        </text>
        <text className="gauge-max" x="60" y="86" textAnchor="middle" aria-hidden="true">
          {max === null ? "points" : `of ${max}`}
        </text>
      </svg>
    </div>
  );
}
