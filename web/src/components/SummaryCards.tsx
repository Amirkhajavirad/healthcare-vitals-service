import { formatTime } from "../lib/format";
import { LEVEL_DISPLAY, LEVELS } from "../lib/levels";
import type { PatientStats } from "../lib/patients";

/** Headline numbers for the patient list, all computed from the GET /patients response. */
export function SummaryCards({ stats }: { stats: PatientStats }) {
  return (
    <ul className="summary-grid" aria-label="Summary">
      {LEVELS.map((level) => (
        <li key={level} className={`card stat-card level-${level}`}>
          <span className="stat-label">
            <span aria-hidden="true" className={`stat-symbol-${level}`}>
              {LEVEL_DISPLAY[level].symbol}
            </span>
            {LEVEL_DISPLAY[level].text} risk
          </span>
          <span className="stat-value" data-testid={`count-${level}`}>
            {stats.counts[level]}
          </span>
          <span className="visually-hidden"> patients</span>
        </li>
      ))}
      <li className="card stat-card">
        <span className="stat-label">Open alerts</span>
        <span className="stat-value" data-testid="open-alerts">
          {stats.openAlerts}
        </span>
      </li>
      <li className="card stat-card">
        <span className="stat-label">Newest reading (data time)</span>
        <span className="stat-value stat-value-sm" data-testid="latest-data">
          {stats.latestDataTime ? formatTime(stats.latestDataTime) : "No readings yet"}
        </span>
      </li>
    </ul>
  );
}
