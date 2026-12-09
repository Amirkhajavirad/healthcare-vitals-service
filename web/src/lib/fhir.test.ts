import type { FhirObservation } from "../api/types";
import { CHARTS, toChartPoints } from "./fhir";

const loinc = (code: string) => ({ coding: [{ system: "http://loinc.org", code }] });
const quantity = (value: number) => ({ value, unit: "u", system: "http://unitsofmeasure.org", code: "u" });

function simple(id: string, code: string, time: string, value: number): FhirObservation {
  return {
    resourceType: "Observation", id, status: "final", code: loinc(code),
    subject: { reference: "Patient/p1" }, effectiveDateTime: time, valueQuantity: quantity(value),
  };
}

function bloodPressure(id: string, time: string, systolic: number, diastolic: number): FhirObservation {
  return {
    resourceType: "Observation", id, status: "final", code: loinc("85354-9"),
    subject: { reference: "Patient/p1" }, effectiveDateTime: time,
    component: [
      { code: loinc("8480-6"), valueQuantity: quantity(systolic) },
      { code: loinc("8462-4"), valueQuantity: quantity(diastolic) },
    ],
  };
}

const heartRateChart = CHARTS.find((c) => c.id === "heart_rate")!;
const bpChart = CHARTS.find((c) => c.id === "blood_pressure")!;

describe("toChartPoints", () => {
  it("keeps only the requested vital and sorts oldest first", () => {
    const data = [
      simple("b", "8867-4", "2026-12-01T12:00:00Z", 90),
      simple("a", "8867-4", "2026-12-01T10:00:00Z", 70),
      simple("x", "9279-1", "2026-12-01T11:00:00Z", 16),
    ];
    const points = toChartPoints(data, heartRateChart);
    expect(points.map((p) => p.value)).toEqual([70, 90]);
    expect(points[0].time).toBeLessThan(points[1].time);
  });

  it("reads systolic and diastolic from the blood pressure components", () => {
    const points = toChartPoints([bloodPressure("c", "2026-12-01T10:00:00Z", 120, 80)], bpChart);
    expect(points).toEqual([{ time: Date.parse("2026-12-01T10:00:00Z"), systolic: 120, diastolic: 80 }]);
  });

  it("skips observations with an unreadable time", () => {
    expect(toChartPoints([simple("a", "8867-4", "not a date", 70)], heartRateChart)).toEqual([]);
  });

  it("returns an empty list when there is nothing for that vital", () => {
    expect(toChartPoints([], heartRateChart)).toEqual([]);
  });

  it("defines a chart for each of the five supported vitals", () => {
    expect(CHARTS.map((c) => c.code)).toEqual(["8867-4", "9279-1", "59408-5", "8310-5", "85354-9"]);
  });
});
