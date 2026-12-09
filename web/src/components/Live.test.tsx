import { fireEvent, render, screen } from "@testing-library/react";
import { LiveProvider, LiveToggle, UpdatedAt, useLiveRefreshMs } from "./Live";

function RefreshProbe() {
  const ms = useLiveRefreshMs();
  return <p data-testid="probe">{ms === null ? "off" : ms}</p>;
}

describe("LiveToggle", () => {
  it("starts paused and says so in text", () => {
    render(
      <LiveProvider>
        <LiveToggle />
        <RefreshProbe />
      </LiveProvider>,
    );
    expect(screen.getByRole("button", { name: "Live updates" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent("Paused");
    expect(screen.getByTestId("probe")).toHaveTextContent("off");
  });

  it("switches to live (5 s polling) and back", () => {
    render(
      <LiveProvider>
        <LiveToggle />
        <RefreshProbe />
      </LiveProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Live updates" }));
    expect(screen.getByRole("button", { name: "Live updates" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Live (every 5 s)");
    expect(screen.getByTestId("probe")).toHaveTextContent("5000");

    fireEvent.click(screen.getByRole("button", { name: "Live updates" }));
    expect(screen.getByRole("status")).toHaveTextContent("Paused");
    expect(screen.getByTestId("probe")).toHaveTextContent("off");
  });

  it("is off without a provider (pages rendered on their own)", () => {
    render(<RefreshProbe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("off");
  });
});

describe("UpdatedAt", () => {
  it("shows the time in UTC with seconds, or nothing before the first answer", () => {
    const { container, rerender } = render(<UpdatedAt time={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<UpdatedAt time={Date.parse("2026-12-09T08:05:09Z")} />);
    expect(screen.getByText("Last fetched 08:05:09 UTC")).toBeInTheDocument();
  });
});
