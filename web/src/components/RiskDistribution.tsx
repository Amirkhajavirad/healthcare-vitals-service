import type { Level } from "../api/types";
import { LEVEL_DISPLAY, LEVELS } from "../lib/levels";
import { describeDistribution } from "../lib/patients";

/** A slim stacked bar of patients per level, with a text legend (symbol + label + count). */
export function RiskDistribution({ counts }: { counts: Record<Level, number> }) {
  const total = LEVELS.reduce((sum, level) => sum + counts[level], 0);
  return (
    <section className="card" aria-labelledby="distribution-heading">
      <div className="section-head">
        <h2 id="distribution-heading">Risk distribution</h2>
        <span className="muted">{total} patients</span>
      </div>
      <div className="distribution" role="img" aria-label={describeDistribution(counts)}>
        {LEVELS.filter((level) => counts[level] > 0).map((level) => (
          <span
            key={level}
            className={`distribution-segment level-${level}`}
            style={{ flexGrow: counts[level] }}
          />
        ))}
      </div>
      <ul className="legend" aria-hidden="true">
        {LEVELS.map((level) => (
          <li key={level}>
            <span className={`stat-symbol-${level}`}>{LEVEL_DISPLAY[level].symbol}</span>
            {LEVEL_DISPLAY[level].text} {counts[level]}
            {total > 0 && ` (${Math.round((counts[level] / total) * 100)}%)`}
          </li>
        ))}
      </ul>
    </section>
  );
}
