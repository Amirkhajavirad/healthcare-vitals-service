import { render, screen } from "@testing-library/react";
import { ScoreGauge, describeGauge } from "./ScoreGauge";

describe("ScoreGauge", () => {
  it("has a text alternative with the score, the maximum from the API and the level", () => {
    render(<ScoreGauge total={8} level="high" max={15} />);
    expect(screen.getByRole("img", { name: "Score 8 out of a possible 15. Risk level: High." })).toBeInTheDocument();
  });

  it("uses whatever maximum it is given (no copy of the scoring numbers)", () => {
    const { container } = render(<ScoreGauge total={5} level="medium" max={20} />);
    expect(container.querySelector(".gauge-total")).toHaveTextContent("5");
    expect(container.querySelector(".gauge-max")).toHaveTextContent("of 20");
    expect(container.querySelector(".gauge-value")).toHaveClass("level-medium");
    const circumference = 2 * Math.PI * 50;
    expect(Number(container.querySelector(".gauge-value")?.getAttribute("stroke-dashoffset"))).toBeCloseTo(
      circumference * 0.75,
    );
  });

  it("fills the whole ring at the maximum", () => {
    const { container } = render(<ScoreGauge total={15} level="high" max={15} />);
    expect(Number(container.querySelector(".gauge-value")?.getAttribute("stroke-dashoffset"))).toBeCloseTo(0);
  });

  it("shows only the number, without a fill, while the maximum is unknown", () => {
    const { container } = render(<ScoreGauge total={8} level="high" max={null} />);
    expect(container.querySelector(".gauge-value")).toBeNull();
    expect(container.querySelector(".gauge-max")).toHaveTextContent("points");
    expect(screen.getByRole("img", { name: "Score 8. Risk level: High." })).toBeInTheDocument();
  });

  it("describes an unknown level", () => {
    expect(describeGauge(0, "unknown", 15)).toBe("Score 0 out of a possible 15. Risk level: Unknown.");
  });
});
