import type { ScoreHistory } from "../api/types";
import { describeScoreHistory, toScorePoints } from "./scoreHistory";

// Deliberately NOT the real config values, to prove nothing is hard-coded.
const history: ScoreHistory = {
  patient_id: "syn-004",
  thresholds: { medium_min: 4, high_min: 9 },
  max_total: 20,
  total_points: 3,
  limit: 500,
  points: [
    { time: "2026-12-01T12:00:00Z", total: 9, level: "high", complete: true },
    { time: "2026-12-01T08:00:00Z", total: 1, level: "low", complete: false },
    { time: "2026-12-01T10:00:00Z", total: 10, level: "high", complete: true },
  ],
};

describe("toScorePoints", () => {
  it("parses times and sorts oldest first", () => {
    const points = toScorePoints(history);
    expect(points.map((p) => p.total)).toEqual([1, 10, 9]);
    expect(points[0].time).toBe(Date.parse("2026-12-01T08:00:00Z"));
  });

  it("skips points with an unreadable time", () => {
    expect(toScorePoints({ ...history, points: [{ time: "nope", total: 1, level: "low", complete: true }] })).toEqual([]);
  });
});

describe("describeScoreHistory", () => {
  it("summarises range, latest, peak, thresholds from the API, incomplete points and alerts", () => {
    const text = describeScoreHistory(history, toScorePoints(history), 2);
    expect(text).toBe(
      "Score over time: 3 points from 2026-12-01 08:00 UTC to 2026-12-01 12:00 UTC. " +
        "Latest total 9 (High). Highest total 10 at 2026-12-01 10:00 UTC. " +
        "Dashed lines mark the Medium threshold (4 points) and the High threshold (9 points). " +
        "1 point had missing or stale vitals, so may underestimate risk. " +
        "2 alerts triggered in this period, shown as vertical markers.",
    );
  });

  it("says when older points were left out by the limit", () => {
    const capped = { ...history, total_points: 812 };
    expect(describeScoreHistory(capped, toScorePoints(capped), 0)).toMatch(/Showing the newest 3 of 812 points\.$/);
  });

  it("handles an empty history", () => {
    expect(describeScoreHistory({ ...history, points: [] }, [], 0)).toBe("Score over time: no points yet.");
  });
});
