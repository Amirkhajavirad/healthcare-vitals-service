import { render, screen, within } from "@testing-library/react";
import type { Alert, ScoredVitalConfig } from "../api/types";
import { CHARTS } from "../lib/fhir";
import { alertMarkers } from "../lib/alerts";
import { VitalChart } from "./VitalChart";

const alert = (id: number, triggered_at: string): Alert => ({
  id, patient_id: "p1", level: "high", score: 8, status: "open",
  created_at: "2026-12-09T00:00:00Z", triggered_at, acknowledged_at: null,
});
const points = [
  { time: Date.parse("2026-12-01T00:00:00Z"), value: 80 },
  { time: Date.parse("2026-12-01T12:00:00Z"), value: 90 },
];

describe("alertMarkers", () => {
  it("keeps alerts inside the chart's time range, oldest first", () => {
    const markers = alertMarkers(
      [
        alert(3, "2026-12-01T12:00:00Z"),
        alert(1, "2026-11-30T00:00:00Z"), // before the first reading
        alert(2, "2026-12-01T06:00:00Z"),
        alert(4, "not a date"),
      ],
      points,
    );
    expect(markers.map((m) => m.alert.id)).toEqual([2, 3]);
    expect(markers[0].time).toBe(Date.parse("2026-12-01T06:00:00Z"));
  });

  it("returns nothing when there are no readings", () => {
    expect(alertMarkers([alert(1, "2026-12-01T06:00:00Z")], [])).toEqual([]);
  });
});

describe("VitalChart text alternatives", () => {
  it("mentions alert markers in the description, a text key and the data table", () => {
    const chart = CHARTS.find((c) => c.id === "heart_rate")!;
    render(<VitalChart chart={chart} points={points} alerts={[alert(7, "2026-12-01T12:00:00Z")]} />);

    expect(screen.getByRole("img", { name: /1 alert triggered in this period/ })).toBeInTheDocument();
    expect(screen.getByText(/Alert markers:/)).toHaveTextContent("▲ High at 12-01 12:00");
    const table = screen.getByRole("region", { name: /heart rate data table/i });
    expect(within(table).getByRole("columnheader", { name: "Alert triggered" })).toBeInTheDocument();
    expect(within(table).getByText("High (score 8)")).toBeInTheDocument();
  });

  it("has no alert column when no alert falls in the range", () => {
    const chart = CHARTS.find((c) => c.id === "heart_rate")!;
    render(<VitalChart chart={chart} points={points} alerts={[]} />);
    expect(screen.queryByText(/Alert markers:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Alert triggered" })).not.toBeInTheDocument();
  });
});

describe("VitalChart score bands", () => {
  // Made-up bands, not the real config.
  const scoring: ScoredVitalConfig = {
    key: "heart_rate", name: "Heart rate", code: "8867-4", scored_component: null, unit: "/min",
    bands: [{ lower: null, upper: 85, points: 0 }, { lower: 85, upper: null, points: 5 }],
  };

  it("lists the bands from the config in visible text and in the description", () => {
    const chart = CHARTS.find((c) => c.id === "heart_rate")!;
    render(<VitalChart chart={chart} points={points} scoring={scoring} />);
    const text = "Score bands: below 85 /min: +0; 85 /min or more: +5.";
    expect(screen.getByText(text)).toBeInTheDocument();
    const description = screen.getByRole("img").getAttribute("aria-label") ?? "";
    expect(description).toContain(`Shaded areas mark the ranges that score points. ${text}`);
  });

  it("says that blood pressure bands apply to systolic only", () => {
    const chart = CHARTS.find((c) => c.id === "blood_pressure")!;
    const bp: ScoredVitalConfig = { ...scoring, key: "systolic_bp", code: "85354-9", scored_component: "8480-6" };
    render(<VitalChart chart={chart} points={[{ time: 1, systolic: 120, diastolic: 80 }]} scoring={bp} />);
    expect(screen.getByText(/apply to the systolic value only/)).toBeInTheDocument();
  });

  it("draws no bands and adds no band text without a config, and the data table still works", () => {
    const chart = CHARTS.find((c) => c.id === "heart_rate")!;
    render(<VitalChart chart={chart} points={points} scoring={null} />);
    expect(screen.queryByText(/Score bands/)).not.toBeInTheDocument();
    expect(screen.getByRole("img")).not.toHaveAccessibleName(/Shaded areas/);
    expect(within(screen.getByRole("region", { name: /heart rate data table/i })).getAllByRole("row")).toHaveLength(3);
  });
});
