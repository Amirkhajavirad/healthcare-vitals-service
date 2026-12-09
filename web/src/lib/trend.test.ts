import type { FhirObservation } from "../api/types";
import { buildVitalTiles, describeTrend, formatAge, formatReading, trendDirection } from "./trend";

describe("trendDirection", () => {
  it.each([
    [80, 90, "up"],
    [90, 80, "down"],
    [37.2, 37.2, "flat"],
    [37.2001, 37.2004, "flat"], // equal at the 3 decimals the database stores
    [37.2, 37.21, "up"],
  ] as const)("previous %s, latest %s -> %s", (previous, latest, expected) => {
    expect(trendDirection(previous, latest)).toBe(expected);
  });

  it("returns null when there is no previous reading or a value is not a number", () => {
    expect(trendDirection(null, 80)).toBeNull();
    expect(trendDirection(undefined, 80)).toBeNull();
    expect(trendDirection(Number.NaN, 80)).toBeNull();
    expect(trendDirection(80, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("describeTrend", () => {
  it("gives the arrow a text alternative", () => {
    expect(describeTrend("up", "88", "/min")).toBe("up from 88 /min");
    expect(describeTrend("down", "97", "%")).toBe("down from 97 %");
    expect(describeTrend("flat", "37", "°C")).toBe("unchanged from 37 °C");
    expect(describeTrend(null, null, "/min")).toBe("no earlier reading to compare");
  });
});

describe("formatAge and formatReading", () => {
  it.each([
    [0, "0 min"],
    [-5, "0 min"],
    [45 * 60_000, "45 min"],
    [2 * 3_600_000, "2 h"],
    [(2 * 60 + 30) * 60_000, "2 h 30 min"],
    [50 * 3_600_000, "2 d 2 h"],
    [72 * 3_600_000, "3 d"],
  ])("%s ms -> %s", (ms, text) => {
    expect(formatAge(ms)).toBe(text);
  });

  it("shows at most one decimal", () => {
    expect(formatReading(36.849)).toBe("36.8");
    expect(formatReading(97)).toBe("97");
  });
});

const loinc = (code: string) => ({ coding: [{ system: "http://loinc.org", code }] });
const qty = (value: number) => ({ value, unit: "u", system: "http://unitsofmeasure.org", code: "u" });
const simple = (id: string, code: string, time: string, value: number): FhirObservation => ({
  resourceType: "Observation", id, status: "final", code: loinc(code),
  subject: { reference: "Patient/p1" }, effectiveDateTime: time, valueQuantity: qty(value),
});
const bp = (id: string, time: string, sys: number, dia: number): FhirObservation => ({
  resourceType: "Observation", id, status: "final", code: loinc("85354-9"),
  subject: { reference: "Patient/p1" }, effectiveDateTime: time,
  component: [
    { code: loinc("8480-6"), valueQuantity: qty(sys) },
    { code: loinc("8462-4"), valueQuantity: qty(dia) },
  ],
});

describe("buildVitalTiles", () => {
  const observations = [
    simple("h2", "8867-4", "2026-12-01T12:00:00Z", 104),
    simple("h1", "8867-4", "2026-12-01T10:00:00Z", 88),
    simple("t1", "8310-5", "2026-12-01T08:00:00Z", 37.04),
    bp("b2", "2026-12-01T12:00:00Z", 110, 70),
    bp("b1", "2026-12-01T10:00:00Z", 118, 76),
  ];

  it("makes one tile per vital that has readings, in the chart order", () => {
    expect(buildVitalTiles(observations).map((t) => t.id)).toEqual(["heart_rate", "temperature", "blood_pressure"]);
    expect(buildVitalTiles([])).toEqual([]);
  });

  it("gives the latest value, the trend versus the previous reading and the age", () => {
    const [hr, temp, bloodPressure] = buildVitalTiles(observations);
    expect(hr).toMatchObject({ latestText: "104", direction: "up", previousText: "88", ageMs: 0, unit: "/min" });
    expect(temp).toMatchObject({ latestText: "37", direction: null, previousText: null, ageMs: 4 * 3_600_000 });
    expect(bloodPressure).toMatchObject({ latestText: "110/70", direction: "down", previousText: "118", trendBasis: "systolic" });
  });
});
