// These types mirror the backend's JSON (see backend/app/api/v1/schemas.py).

export type Level = "low" | "medium" | "high" | "unknown";

export interface PatientSummary {
  id: string;
  level: Level;
  total: number;
  complete: boolean;
  as_of: string | null;
  open_alerts: number;
}

export interface ScoreComponent {
  key: string;
  name: string;
  status: "scored" | "missing" | "stale";
  value: number | null;
  points: number | null;
  observed_at: string | null;
}

export interface Score {
  patient_id: string;
  total: number;
  level: Level;
  complete: boolean;
  as_of: string | null;
  components: ScoreComponent[];
}

export interface ScoreHistoryPoint {
  time: string;
  total: number;
  level: Level;
  complete: boolean;
}

export interface ScoreHistory {
  patient_id: string;
  /** Lowest total for each level, from backend/app/config.py. Never hard-code these. */
  thresholds: { medium_min: number; high_min: number };
  /** Highest total the scoring can produce, computed by the backend from its config. */
  max_total: number;
  /** Distinct observation times in the database, before the limit. */
  total_points: number;
  limit: number;
  /** Oldest first. */
  points: ScoreHistoryPoint[];
}

export interface Alert {
  id: number;
  patient_id: string;
  level: "medium" | "high";
  score: number;
  status: "open" | "acknowledged";
  created_at: string;
  triggered_at: string;
  acknowledged_at: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface FhirCoding {
  system: string;
  code: string;
  display?: string;
}

export interface FhirQuantity {
  value: number;
  unit: string;
  system: string;
  code: string;
}

export interface FhirObservation {
  resourceType: "Observation";
  id: string;
  status: string;
  code: { coding: FhirCoding[] };
  subject: { reference: string };
  effectiveDateTime: string;
  valueQuantity?: FhirQuantity;
  component?: { code: { coding: FhirCoding[] }; valueQuantity: FhirQuantity }[];
}
