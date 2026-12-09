import { render, screen } from "@testing-library/react";
import { RiskBadge } from "./RiskBadge";

describe("RiskBadge", () => {
  it.each([
    ["high", "High"],
    ["medium", "Medium"],
    ["low", "Low"],
    ["unknown", "Unknown"],
  ] as const)("shows a text label for level %s (not colour alone)", (level, label) => {
    render(<RiskBadge level={level} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("adds a level class for the colour, on top of the text", () => {
    render(<RiskBadge level="high" />);
    expect(screen.getByText("High")).toHaveClass("badge", "badge-high");
  });

  it("has a screen-reader prefix and hides the decorative symbol", () => {
    const { container } = render(<RiskBadge level="medium" />);
    expect(screen.getByText("Risk level:")).toHaveClass("visually-hidden");
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent("◆");
  });
});
