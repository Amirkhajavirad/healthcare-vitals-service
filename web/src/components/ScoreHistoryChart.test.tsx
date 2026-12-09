import { render, screen, within } from "@testing-library/react";
import type { Alert, ScoreHistory } from "../api/types";
import { ScoreHistoryChart } from "./ScoreHistoryChart";

// Thresholds and maximum differ from the real config on purpose: the chart must use the API's values.
const history: ScoreHistory = {
  patient_id: "syn-004",
  thresholds: { medium_min: 4, high_min: 9 },
  max_total: 20,
  total_points: 2,
  limit: 500,
  points: [
    { time: "2026-12-01T10:00:00Z", total: 2, level: "low", complete: false },
    { time: "2026-12-01T12:00:00Z", total: 9, level: "high", complete: true },
  ],
};
const alert: Alert = {
  id: 3, patient_id: "syn-004", level: "high", score: 9, status: "open",
  created_at: "2026-12-09T00:00:00Z", triggered_at: "2026-12-01T12:00:00Z", acknowledged_at: null,
};

describe("ScoreHistoryChart", () => {
  it("describes the chart in text, with the thresholds from the API", () => {
    render(<ScoreHistoryChart history={history} alerts={[alert]} />);
    const picture = screen.getByRole("img");
    expect(picture).toHaveAccessibleName(/Medium threshold \(4 points\) and the High threshold \(9 points\)/);
    expect(picture).toHaveAccessibleName(/1 alert triggered/);
    expect(screen.getByText(/Medium from 4 points/)).toBeInTheDocument();
    expect(screen.getByText(/High from 9 points/)).toBeInTheDocument();
    expect(screen.getByText(/Alert markers: ▲ High at 12-01 12:00/)).toBeInTheDocument();
  });

  it("has a data table fallback, newest first, with completeness and alerts", () => {
    render(<ScoreHistoryChart history={history} alerts={[alert]} />);
    const table = screen.getByRole("region", { name: "Score history data table" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("2026-12-01 12:00 UTC9HighYesHigh (score 9)");
    expect(rows[1]).toHaveTextContent("No (may underestimate risk)");
  });

  it("says how many points exist when the API capped them", () => {
    render(<ScoreHistoryChart history={{ ...history, total_points: 900 }} />);
    expect(screen.getByText(/2 points \(newest of 900\)/)).toBeInTheDocument();
  });

  it("shows a message instead of a chart when there are no points", () => {
    render(<ScoreHistoryChart history={{ ...history, points: [], total_points: 0 }} />);
    expect(screen.getByText("No score history yet.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
