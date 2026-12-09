import { render, screen } from "@testing-library/react";
import type { VitalTile } from "../lib/trend";
import { VitalTiles } from "./VitalTiles";

const base: VitalTile = {
  id: "heart_rate", label: "Heart rate", unit: "/min", latestText: "104",
  latestTime: Date.parse("2026-12-01T12:00:00Z"), ageMs: 0, direction: "up", previousText: "88", trendBasis: null,
};

describe("VitalTiles", () => {
  it("shows the value, a hidden arrow and its text alternative", () => {
    const { container } = render(<VitalTiles tiles={[base]} />);
    expect(screen.getByText("104")).toBeInTheDocument();
    expect(container.querySelector(".tile-trend")).toHaveTextContent("↑");
    expect(container.querySelector(".tile-trend")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText(/up from 88 \/min/)).toHaveClass("visually-hidden");
    expect(screen.getByText(/newest reading/)).toHaveTextContent("2026-12-01 12:00 UTC · newest reading");
  });

  it("says how much older a reading is, and what the blood pressure trend is based on", () => {
    render(
      <VitalTiles
        tiles={[{ ...base, id: "blood_pressure", label: "Blood pressure", unit: "mmHg", latestText: "110/70", direction: "down", previousText: "118", trendBasis: "systolic", ageMs: 2 * 3_600_000 }]}
      />,
    );
    expect(screen.getByText(/2 h before newest reading/)).toBeInTheDocument();
    expect(screen.getByText(/systolic down from 118 mmHg/)).toBeInTheDocument();
  });

  it("shows no arrow when there is no earlier reading", () => {
    const { container } = render(<VitalTiles tiles={[{ ...base, direction: null, previousText: null }]} />);
    expect(container.querySelector(".tile-trend")).toBeNull();
    expect(screen.getByText(/no earlier reading to compare/)).toBeInTheDocument();
  });
});
