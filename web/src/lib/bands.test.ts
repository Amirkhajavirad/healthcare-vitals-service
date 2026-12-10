import type { ScoringConfig } from "../api/types";
import { BAND_MAX_OPACITY, bandHasLabelRoom, bandOpacity, describeBand, describeBands, scoredPart, vitalForChart, visibleBands, yRange } from "./bands";
import { CHARTS } from "./fhir";

// Made-up bands and codes' bands (NOT the real config) to prove nothing is hard-coded.
const config: ScoringConfig = {
  vitals: [
    {
      key: "heart_rate", name: "Heart rate", code: "8867-4", scored_component: null, unit: "/min",
      bands: [
        { lower: null, upper: 50, points: 2 },
        { lower: 50, upper: 100, points: 0 },
        { lower: 100, upper: null, points: 4 },
      ],
    },
    {
      key: "systolic_bp", name: "Systolic blood pressure", code: "85354-9", scored_component: "8480-6", unit: "mm[Hg]",
      bands: [{ lower: null, upper: 95, points: 1 }, { lower: 95, upper: null, points: 0 }],
    },
  ],
  thresholds: { medium_min: 4, high_min: 9 },
  max_total: 20,
  max_reading_age_seconds: 3600,
  alert_levels: ["medium", "high"],
};
const chart = (id: string) => CHARTS.find((c) => c.id === id)!;

describe("vitalForChart", () => {
  it("matches charts to scored vitals by LOINC code", () => {
    expect(vitalForChart(config, chart("heart_rate"))?.key).toBe("heart_rate");
    expect(vitalForChart(config, chart("blood_pressure"))?.key).toBe("systolic_bp");
    expect(vitalForChart(config, chart("temperature"))).toBeNull(); // not in this config
    expect(vitalForChart(null, chart("heart_rate"))).toBeNull();
  });
});

describe("describing bands", () => {
  it("puts each half-open band in words", () => {
    expect(describeBand({ lower: null, upper: 50, points: 2 }, "/min")).toBe("below 50 /min: +2");
    expect(describeBand({ lower: 50, upper: 100, points: 0 }, "/min")).toBe("50 to below 100 /min: +0");
    expect(describeBand({ lower: 100, upper: null, points: 4 }, "/min")).toBe("100 /min or more: +4");
    expect(describeBand({ lower: null, upper: null, points: 1 }, "/min")).toBe("any value: +1");
  });

  it("lists all bands, and says when only the systolic value is scored", () => {
    expect(describeBands(config.vitals[0], "/min")).toBe(
      "Score bands: below 50 /min: +2; 50 to below 100 /min: +0; 100 /min or more: +4.",
    );
    expect(describeBands(config.vitals[1], "mmHg")).toBe(
      "Score bands (apply to the systolic value only): below 95 mmHg: +1; 95 mmHg or more: +0.",
    );
    expect(scoredPart(config.vitals[0])).toBeNull();
    expect(scoredPart({ ...config.vitals[1], scored_component: "1234-5" })).toBe("component 1234-5");
  });
});

describe("yRange and visibleBands", () => {
  it("pads the data range to whole numbers", () => {
    expect(yRange([{ time: 1, value: 60 }, { time: 2, value: 80 }], ["value"])).toEqual([58, 82]);
    expect(yRange([{ time: 1, systolic: 120, diastolic: 80 }], ["systolic", "diastolic"])).toEqual([76, 124]);
    expect(yRange([], ["value"])).toEqual([0, 1]);
  });

  it("keeps bands that score points and clips them to the visible range", () => {
    expect(visibleBands(config.vitals[0].bands, [40, 120])).toEqual([
      { y1: 40, y2: 50, points: 2 },
      { y1: 100, y2: 120, points: 4 },
    ]);
    expect(visibleBands(config.vitals[0].bands, [60, 90])).toEqual([]); // only the 0-point band is visible
  });

  it("caps the tint so labels stay readable", () => {
    expect(bandOpacity(1)).toBeCloseTo(0.05);
    expect(bandOpacity(3)).toBeCloseTo(0.15);
    expect(bandOpacity(10)).toBe(BAND_MAX_OPACITY);
    expect(bandOpacity(-1)).toBe(0);
  });
});

describe("bandHasLabelRoom", () => {
  it("labels bands that cover enough of the y-range, not slivers at the edge", () => {
    expect(bandHasLabelRoom({ y1: 35, y2: 36.1, points: 1 }, [35, 41])).toBe(true);
    expect(bandHasLabelRoom({ y1: 35, y2: 35.1, points: 3 }, [35, 41])).toBe(false);
  });

  it("labels nothing on an empty range", () => {
    expect(bandHasLabelRoom({ y1: 1, y2: 1, points: 1 }, [1, 1])).toBe(false);
  });
});
