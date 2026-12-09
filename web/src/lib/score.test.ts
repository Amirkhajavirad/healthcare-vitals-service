import { SCORE_MAX, gaugeFraction } from "./score";

describe("gaugeFraction", () => {
  it("is the share of the maximum, clamped to 0..1", () => {
    expect(SCORE_MAX).toBe(15);
    expect(gaugeFraction(0)).toBe(0);
    expect(gaugeFraction(3)).toBeCloseTo(0.2);
    expect(gaugeFraction(15)).toBe(1);
    expect(gaugeFraction(99)).toBe(1);
    expect(gaugeFraction(-1)).toBe(0);
    expect(gaugeFraction(Number.NaN)).toBe(0);
    expect(gaugeFraction(5, 0)).toBe(0);
  });
});
