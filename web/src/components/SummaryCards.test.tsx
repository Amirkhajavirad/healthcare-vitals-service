import { render, screen } from "@testing-library/react";
import { summarize } from "../lib/patients";
import { SummaryCards } from "./SummaryCards";

describe("SummaryCards", () => {
  it("shows patients per level, open alerts and the latest data time", () => {
    const stats = summarize([
      { id: "a", level: "high", total: 8, complete: true, as_of: "2026-12-01T12:00:00Z", open_alerts: 2 },
      { id: "b", level: "high", total: 7, complete: true, as_of: "2026-12-01T10:00:00Z", open_alerts: 1 },
      { id: "c", level: "low", total: 1, complete: true, as_of: "2026-12-01T11:00:00Z", open_alerts: 0 },
      { id: "d", level: "unknown", total: 0, complete: false, as_of: null, open_alerts: 0 },
    ]);
    render(<SummaryCards stats={stats} />);
    expect(screen.getByTestId("count-high")).toHaveTextContent("2");
    expect(screen.getByTestId("count-medium")).toHaveTextContent("0");
    expect(screen.getByTestId("count-low")).toHaveTextContent("1");
    expect(screen.getByTestId("count-unknown")).toHaveTextContent("1");
    expect(screen.getByTestId("open-alerts")).toHaveTextContent("3");
    expect(screen.getByTestId("latest-data")).toHaveTextContent("2026-12-01 12:00 UTC");
    // the label says this is the time of the data, not when the page fetched it
    expect(screen.getByText("Newest reading (data time)")).toBeInTheDocument();
  });

  it("labels each level with text, not only colour", () => {
    render(<SummaryCards stats={summarize([])} />);
    for (const label of ["High risk", "Medium risk", "Low risk", "Unknown risk"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByTestId("latest-data")).toHaveTextContent("No readings yet");
  });
});
