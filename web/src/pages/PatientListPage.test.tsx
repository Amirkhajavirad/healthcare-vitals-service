import { render, screen } from "@testing-library/react";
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
