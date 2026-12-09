import { render, screen } from "@testing-library/react";
import { ScoreGauge, describeGauge } from "./ScoreGauge";

describe("ScoreGauge", () => {
  it("has a text alternative with the score, the maximum and the level", () => {
    render(<ScoreGauge total={8} level="high" />);
    expect(screen.getByRole("img", { name: "Score 8 out of a possible 15. Risk level: High." })).toBeInTheDocument();
  });

  it("draws the total in the middle of the ring", () => {
    const { container } = render(<ScoreGauge total={5} level="medium" />);
    expect(container.querySelector(".gauge-total")).toHaveTextContent("5");
    expect(container.querySelector(".gauge-max")).toHaveTextContent("of 15");
    expect(container.querySelector(".gauge-value")).toHaveClass("level-medium");
  });

  it("fills the ring in proportion to the score", () => {
    const { container } = render(<ScoreGauge total={15} level="high" />);
    expect(Number(container.querySelector(".gauge-value")?.getAttribute("stroke-dashoffset"))).toBeCloseTo(0);
  });

  it("describes an unknown level", () => {
    expect(describeGauge(0, "unknown")).toBe("Score 0 out of a possible 15. Risk level: Unknown.");
  });
});
