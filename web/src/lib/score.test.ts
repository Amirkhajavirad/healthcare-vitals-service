import { gaugeFraction } from "./score";

describe("gaugeFraction", () => {
  it("is the share of the maximum given by the API, clamped to 0..1", () => {
    expect(gaugeFraction(0, 15)).toBe(0);
    expect(gaugeFraction(3, 15)).toBeCloseTo(0.2);
    expect(gaugeFraction(5, 20)).toBeCloseTo(0.25);
    expect(gaugeFraction(15, 15)).toBe(1);
    expect(gaugeFraction(99, 15)).toBe(1);
    expect(gaugeFraction(-1, 15)).toBe(0);
    expect(gaugeFraction(Number.NaN, 15)).toBe(0);
    expect(gaugeFraction(5, 0)).toBe(0);
    expect(gaugeFraction(5, Number.NaN)).toBe(0);
  });
});
