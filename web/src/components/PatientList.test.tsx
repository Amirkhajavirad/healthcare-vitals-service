import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { PatientSummary } from "../api/types";
import { PatientList } from "./PatientList";

const patients: PatientSummary[] = [
  { id: "syn-004", level: "high", total: 8, complete: true, as_of: "2026-12-01T12:00:00Z", open_alerts: 2 },
  { id: "syn-002", level: "medium", total: 5, complete: false, as_of: "2026-12-01T10:00:00Z", open_alerts: 1 },
  { id: "syn-001", level: "low", total: 0, complete: true, as_of: null, open_alerts: 0 },
];

function renderList() {
  return render(
    <MemoryRouter>
      <PatientList patients={patients} />
    </MemoryRouter>,
  );
}

describe("PatientList", () => {
  it("has an accessible table caption", () => {
    renderList();
    expect(screen.getByRole("table", { name: /sorted by current risk/i })).toBeInTheDocument();
  });

  it("renders one row per patient, in the order given", () => {
    renderList();
    const rows = screen.getAllByRole("row").slice(1); // skip the header row
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText("syn-004")).toBeInTheDocument();
    expect(within(rows[1]).getByText("syn-002")).toBeInTheDocument();
    expect(within(rows[2]).getByText("syn-001")).toBeInTheDocument();
  });

  it("links every patient to their detail page", () => {
    renderList();
    expect(screen.getByRole("link", { name: "syn-004" })).toHaveAttribute("href", "/patients/syn-004");
  });

  it("shows the risk as text, not only colour", () => {
    renderList();
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("Medium")).toBeInTheDocument();
    expect(screen.getByText("Low")).toBeInTheDocument();
  });

  it("flags an incomplete score and shows open alert counts", () => {
    renderList();
    expect(screen.getAllByText(/incomplete/i)).toHaveLength(1);
    const row = screen.getByText("syn-002").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("1")).toBeInTheDocument();
  });

  it("formats times in UTC and shows a dash when there is no reading", () => {
    renderList();
    expect(screen.getByText("2026-12-01 12:00 UTC")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});

describe("PatientList scroll container", () => {
  it("is a named region, not a tab stop while it does not scroll (jsdom has no layout)", () => {
    renderList();
    const region = screen.getByRole("region", { name: "Patient table" });
    expect(region).not.toHaveAttribute("tabindex");
    expect(screen.queryByText(/Scroll sideways/)).not.toBeInTheDocument();
  });
});
