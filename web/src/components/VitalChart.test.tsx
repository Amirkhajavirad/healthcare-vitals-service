import { render, screen, within } from "@testing-library/react";
import type { Alert } from "../api/types";
import { CHARTS } from "../lib/fhir";
import { VitalChart, alertMarkers } from "./VitalChart";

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
  beforeAll(() => {
    // jsdom has no layout engine; the chart picture itself is not under test here.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterAll(() => vi.unstubAllGlobals());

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
