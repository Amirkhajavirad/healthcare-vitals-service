import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { listPatients } from "../api/client";
import type { Page, PatientSummary } from "../api/types";
import { LiveProvider, LiveToggle } from "../components/Live";
import { PatientListPage } from "./PatientListPage";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, listPatients: vi.fn() };
});
const mockedList = vi.mocked(listPatients);

const page = (items: PatientSummary[]): Page<PatientSummary> => ({ items, total: items.length, limit: 500, offset: 0 });
const first = page([
  { id: "syn-004", level: "medium", total: 5, complete: true, as_of: "2026-12-01T12:00:00Z", open_alerts: 1 },
  { id: "syn-001", level: "low", total: 0, complete: true, as_of: "2026-12-01T12:00:00Z", open_alerts: 0 },
]);
const second = page([
  { id: "syn-004", level: "high", total: 8, complete: true, as_of: "2026-12-01T14:00:00Z", open_alerts: 2 },
  { id: "syn-001", level: "low", total: 0, complete: true, as_of: "2026-12-01T12:00:00Z", open_alerts: 0 },
]);

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function renderLivePage() {
  return render(
    <MemoryRouter>
      <LiveProvider>
        <LiveToggle />
        <PatientListPage />
      </LiveProvider>
    </MemoryRouter>,
  );
}

function row(id: string) {
  return screen.getByRole("link", { name: id }).closest("tr") as HTMLElement;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("PatientListPage in live mode", () => {
  it("does not poll while paused", async () => {
    mockedList.mockResolvedValue(first);
    renderLivePage();
    await advance(0);
    expect(screen.getByText("Last fetched 12:00:00 UTC")).toBeInTheDocument();
    await advance(60_000);
    expect(mockedList).toHaveBeenCalledTimes(1);
  });

  it("polls every 5 seconds when live, updates the time and briefly marks changed rows", async () => {
    mockedList.mockResolvedValueOnce(first).mockResolvedValueOnce(first).mockResolvedValue(second);
    renderLivePage();
    await advance(0);
    fireEvent.click(screen.getByRole("button", { name: "Live updates" }));
    await advance(0); // switching on reloads at once (same data: nothing marked)
    expect(within(row("syn-004")).queryByText("updated")).not.toBeInTheDocument();

    await advance(5000);
    expect(mockedList).toHaveBeenCalledTimes(3);
    expect(screen.getByText("Last fetched 12:00:05 UTC")).toBeInTheDocument();
    expect(within(row("syn-004")).getByText("High")).toBeInTheDocument();
    expect(row("syn-004")).toHaveClass("row-changed");
    expect(within(row("syn-004")).getByText("updated")).toBeInTheDocument();
    expect(row("syn-001")).not.toHaveClass("row-changed");
    expect(screen.getByTestId("count-high")).toHaveTextContent("1");

    await advance(2500); // the highlight goes away
    expect(row("syn-004")).not.toHaveClass("row-changed");
  });

  it("stops polling when switched back to paused", async () => {
    mockedList.mockResolvedValue(first);
    renderLivePage();
    await advance(0);
    fireEvent.click(screen.getByRole("button", { name: "Live updates" }));
    await advance(5000);
    fireEvent.click(screen.getByRole("button", { name: "Live updates" }));
    await advance(0);
    const calls = mockedList.mock.calls.length;
    await advance(60_000);
    expect(mockedList).toHaveBeenCalledTimes(calls);
  });
});
