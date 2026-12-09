import type { FhirCoding, FhirObservation } from "../api/types";

const LOINC = "http://loinc.org";
const BP_PANEL = "85354-9";
export const SYSTOLIC = "8480-6";
const DIASTOLIC = "8462-4";

export interface ChartPoint {
  time: number; // milliseconds since 1970 (what the chart's time axis wants)
  value?: number;
  systolic?: number;
  diastolic?: number;
}

export interface ChartLine {
  key: "value" | "systolic" | "diastolic";
  label: string;
  dashed?: boolean; // a dashed line, so two lines differ by pattern and not only by colour
}

export interface ChartDefinition {
  id: string;
  title: string;
  unit: string;
  code: string; // LOINC code of the observation
  lines: ChartLine[];
}

export const CHARTS: ChartDefinition[] = [
  { id: "heart_rate", title: "Heart rate", unit: "/min", code: "8867-4", lines: [{ key: "value", label: "Heart rate" }] },
  { id: "respiratory_rate", title: "Respiratory rate", unit: "/min", code: "9279-1", lines: [{ key: "value", label: "Respiratory rate" }] },
  { id: "oxygen_saturation", title: "Oxygen saturation", unit: "%", code: "59408-5", lines: [{ key: "value", label: "Oxygen saturation" }] },
  { id: "temperature", title: "Body temperature", unit: "°C", code: "8310-5", lines: [{ key: "value", label: "Temperature" }] },
  {
    id: "blood_pressure",
    title: "Blood pressure",
    unit: "mmHg",
    code: BP_PANEL,
    lines: [
      { key: "systolic", label: "Systolic" },
      { key: "diastolic", label: "Diastolic", dashed: true },
    ],
  },
];

function loincCode(coding: FhirCoding[]): string | null {
  return coding.find((c) => c.system === LOINC)?.code ?? null;
}

function componentValue(observation: FhirObservation, code: string): number | null {
  const match = observation.component?.find((c) => loincCode(c.code.coding) === code);
  return match ? match.valueQuantity.value : null;
}

/** Turn FHIR Observations into points for ONE chart, oldest first. */
export function toChartPoints(observations: FhirObservation[], chart: ChartDefinition): ChartPoint[] {
  const points: ChartPoint[] = [];
  for (const observation of observations) {
    if (loincCode(observation.code.coding) !== chart.code) {
      continue;
    }
    const time = Date.parse(observation.effectiveDateTime);
    if (Number.isNaN(time)) {
      continue;
    }
    if (chart.code === BP_PANEL) {
      const systolic = componentValue(observation, SYSTOLIC);
      const diastolic = componentValue(observation, DIASTOLIC);
      if (systolic !== null && diastolic !== null) {
        points.push({ time, systolic, diastolic });
      }
    } else if (observation.valueQuantity) {
      points.push({ time, value: observation.valueQuantity.value });
    }
  }
  return points.sort((a, b) => a.time - b.time);
}
