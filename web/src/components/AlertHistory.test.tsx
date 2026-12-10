import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, acknowledgeAlert } from "../api/client";
import type { Alert } from "../api/types";
import { AlertHistory } from "./AlertHistory";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, acknowledgeAlert: vi.fn() };
});

const mockedAcknowledge = vi.mocked(acknowledgeAlert);

const openAlert: Alert = {
  id: 14,
  patient_id: "syn-004",
  level: "high",
  score: 8,
  status: "open",
  created_at: "2026-12-09T20:41:41Z",
  triggered_at: "2026-12-01T02:00:00Z",
  acknowledged_at: null,
};
const doneAlert: Alert = {
  ...openAlert,
  id: 5,
  level: "medium",
  score: 5,
  status: "acknowledged",
  acknowledged_at: "2026-12-09T21:00:00Z",
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("AlertHistory", () => {
  it("shows an empty message when there are no alerts", () => {
    render(<AlertHistory alerts={[]} onChanged={vi.fn()} />);
    expect(screen.getByText(/no alerts for this patient/i)).toBeInTheDocument();
  });

  it("offers an Acknowledge button only for open alerts", () => {
    render(<AlertHistory alerts={[openAlert, doneAlert]} onChanged={vi.fn()} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /acknowledge high alert 14/i })).toBeInTheDocument();
  });

  it("acknowledges the alert and asks the parent to reload", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    mockedAcknowledge.mockResolvedValue({ ...openAlert, status: "acknowledged" });
    render(<AlertHistory alerts={[openAlert]} onChanged={onChanged} />);

    await user.click(screen.getByRole("button", { name: /acknowledge high alert 14/i }));

    expect(mockedAcknowledge).toHaveBeenCalledWith(14);
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("shows an error message and keeps the button when the request fails", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    mockedAcknowledge.mockRejectedValue(new ApiError("Alert 14 not found", 404));
    render(<AlertHistory alerts={[openAlert]} onChanged={onChanged} />);

    await user.click(screen.getByRole("button", { name: /acknowledge high alert 14/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Alert 14 not found");
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /acknowledge high alert 14/i })).toBeEnabled();
  });
});

describe("AlertHistory scroll container", () => {
  it("is a named region around the table", () => {
    render(<AlertHistory alerts={[openAlert]} onChanged={vi.fn()} />);
    const region = screen.getByRole("region", { name: "Alert history table" });
    expect(region).toContainElement(screen.getByRole("table", { name: "Alerts, newest first" }));
  });
});
