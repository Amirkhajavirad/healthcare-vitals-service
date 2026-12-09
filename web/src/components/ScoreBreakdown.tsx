import type { Score } from "../api/types";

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

/** The per-vital table behind the total shown in ScoreSummary. */
export function ScoreBreakdown({ score }: { score: Score }) {
  return (
    <section aria-labelledby="breakdown-heading">
      <h2 id="breakdown-heading">Score breakdown</h2>
      <div className="card table-card">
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
                  <td className="tabular">
                    {component.value === null
                      ? "—"
                      : `${component.value} ${UNITS[component.key] ?? ""}`.trim()}
                  </td>
                  <td className="tabular">{component.points === null ? "—" : component.points}</td>
                  <td>{STATUS_TEXT[component.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
