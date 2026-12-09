import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ApiError, listPatients } from "../api/client";
import type { Page, PatientSummary } from "../api/types";
import { PatientListPage } from "./PatientListPage";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, listPatients: vi.fn() };
});

const mockedList = vi.mocked(listPatients);

const onePatient: Page<PatientSummary> = {
  items: [{ id: "syn-004", level: "high", total: 8, complete: true, as_of: "2026-12-01T12:00:00Z", open_alerts: 1 }],
  total: 1,
  limit: 500,
  offset: 0,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <PatientListPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("PatientListPage states", () => {
  it("shows a loading message, then the patients", async () => {
    mockedList.mockResolvedValue(onePatient);
    renderPage();
    expect(screen.getByRole("status")).toHaveTextContent(/loading patients/i);
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows an empty state with a hint when there are no patients", async () => {
    mockedList.mockResolvedValue({ items: [], total: 0, limit: 500, offset: 0 });
    renderPage();
    expect(await screen.findByText(/no patients yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows an error with a retry button that recovers", async () => {
    const user = userEvent.setup();
    mockedList
      .mockRejectedValueOnce(new ApiError("Cannot reach the server. Is the API running?", 0))
      .mockResolvedValueOnce(onePatient);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(/cannot reach the server/i);
    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

const many: Page<PatientSummary> = {
  items: [
    { id: "syn-004", level: "high", total: 9, complete: true, as_of: "2026-12-01T12:00:00Z", open_alerts: 2 },
    { id: "syn-008", level: "high", total: 7, complete: true, as_of: "2026-12-01T10:00:00Z", open_alerts: 1 },
    { id: "syn-003", level: "medium", total: 5, complete: false, as_of: "2026-12-01T11:00:00Z", open_alerts: 1 },
    { id: "syn-001", level: "low", total: 1, complete: true, as_of: "2026-12-01T09:00:00Z", open_alerts: 0 },
    { id: "syn-012", level: "unknown", total: 0, complete: false, as_of: null, open_alerts: 0 },
  ],
  total: 5,
  limit: 500,
  offset: 0,
};

function rowIds() {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getByRole("link").textContent);
}

describe("PatientListPage summary, search, filters and sorting", () => {
  it("shows summary cards and the distribution computed from the API data", async () => {
    mockedList.mockResolvedValue(many);
    renderPage();
    expect(await screen.findByTestId("count-high")).toHaveTextContent("2");
    expect(screen.getByTestId("count-medium")).toHaveTextContent("1");
    expect(screen.getByTestId("count-low")).toHaveTextContent("1");
    expect(screen.getByTestId("count-unknown")).toHaveTextContent("1");
    expect(screen.getByTestId("open-alerts")).toHaveTextContent("4");
    expect(screen.getByTestId("latest-data")).toHaveTextContent("2026-12-01 12:00 UTC");
    expect(
      screen.getByRole("img", { name: "Risk distribution of 5 patients: 2 High, 1 Medium, 1 Low, 1 Unknown." }),
    ).toBeInTheDocument();
  });

  it("sorts by risk (highest first) by default", async () => {
    mockedList.mockResolvedValue(many);
    renderPage();
    await screen.findByRole("table");
    expect(rowIds()).toEqual(["syn-004", "syn-008", "syn-003", "syn-001", "syn-012"]);
    expect(screen.getByRole("columnheader", { name: /risk/i })).toHaveAttribute("aria-sort", "descending");
  });

  it("sorts by a column when its header is clicked, and flips on a second click", async () => {
    const user = userEvent.setup();
    mockedList.mockResolvedValue(many);
    renderPage();
    await screen.findByRole("table");

    await user.click(screen.getByRole("button", { name: /^patient/i }));
    expect(rowIds()).toEqual(["syn-001", "syn-003", "syn-004", "syn-008", "syn-012"]);
    expect(screen.getByRole("columnheader", { name: /^patient/i })).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByRole("columnheader", { name: /risk/i })).toHaveAttribute("aria-sort", "none");
    expect(screen.getByRole("table", { name: "Patients sorted by patient id (A to Z)" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^patient/i }));
    expect(rowIds()[0]).toBe("syn-012");
  });

  it("filters by search text", async () => {
    const user = userEvent.setup();
    mockedList.mockResolvedValue(many);
    renderPage();
    await user.type(await screen.findByLabelText(/search by patient id/i), "00");
    expect(rowIds()).toEqual(["syn-004", "syn-008", "syn-003", "syn-001"]);
    expect(screen.getByText("Showing 4 of 5 patients")).toBeInTheDocument();
  });

  it("filters by level chips, and All levels resets", async () => {
    const user = userEvent.setup();
    mockedList.mockResolvedValue(many);
    renderPage();
    await screen.findByRole("table");
    const allChip = screen.getByRole("button", { name: /all levels/i });
    expect(allChip).toHaveAttribute("aria-pressed", "true");

    const highChip = screen.getByRole("button", { name: /^high/i });
    await user.click(highChip);
    expect(highChip).toHaveAttribute("aria-pressed", "true");
    expect(allChip).toHaveAttribute("aria-pressed", "false");
    expect(rowIds()).toEqual(["syn-004", "syn-008"]);

    await user.click(screen.getByRole("button", { name: /^medium/i }));
    expect(rowIds()).toEqual(["syn-004", "syn-008", "syn-003"]);

    await user.click(allChip);
    expect(rowIds()).toHaveLength(5);
  });

  it("shows a clear empty state when nothing matches, with a way back", async () => {
    const user = userEvent.setup();
    mockedList.mockResolvedValue(many);
    renderPage();
    await user.type(await screen.findByLabelText(/search by patient id/i), "zzz");
    expect(screen.getByText(/no patients match/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /clear search and filters/i }));
    expect(rowIds()).toHaveLength(5);
    expect(screen.getByLabelText(/search by patient id/i)).toHaveValue("");
  });
});
