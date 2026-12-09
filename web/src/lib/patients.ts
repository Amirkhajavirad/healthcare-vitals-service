import type { Level, PatientSummary } from "../api/types";
import { LEVEL_DISPLAY, LEVEL_RANK, LEVELS } from "./levels";

export interface PatientStats {
  counts: Record<Level, number>;
  patients: number;
  openAlerts: number;
  /** Newest `as_of` across all patients (ISO string), or null when nobody has readings. */
  latestDataTime: string | null;
}

/** Numbers for the summary cards, computed only from the GET /patients response. */
export function summarize(patients: readonly PatientSummary[]): PatientStats {
  const counts: Record<Level, number> = { high: 0, medium: 0, low: 0, unknown: 0 };
  let openAlerts = 0;
  let latestDataTime: string | null = null;
  let latestMs = -Infinity;
  for (const patient of patients) {
    counts[patient.level] += 1;
    openAlerts += patient.open_alerts;
    if (patient.as_of) {
      const ms = Date.parse(patient.as_of);
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
        latestDataTime = patient.as_of;
      }
    }
  }
  return { counts, patients: patients.length, openAlerts, latestDataTime };
}

/** Case-insensitive search on the patient id; an empty level set means "all levels". */
export function filterPatients(
  patients: readonly PatientSummary[],
  query: string,
  levels: ReadonlySet<Level>,
): PatientSummary[] {
  const needle = query.trim().toLowerCase();
  return patients.filter(
    (patient) =>
      (levels.size === 0 || levels.has(patient.level)) &&
      (needle === "" || patient.id.toLowerCase().includes(needle)),
  );
}

export type SortKey = "id" | "risk" | "total" | "open_alerts" | "as_of";
export type SortDirection = "asc" | "desc";
export interface SortState {
  key: SortKey;
  direction: SortDirection;
}

/** Same order as the API: highest level first, then highest score, then id. */
export const DEFAULT_SORT: SortState = { key: "risk", direction: "desc" };

const byId = (a: PatientSummary, b: PatientSummary) =>
  a.id.localeCompare(b.id, undefined, { numeric: true });

function timeOf(patient: PatientSummary): number {
  const ms = patient.as_of ? Date.parse(patient.as_of) : Number.NaN;
  return Number.isNaN(ms) ? -Infinity : ms;
}

const ASCENDING: Record<SortKey, (a: PatientSummary, b: PatientSummary) => number> = {
  id: byId,
  risk: (a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || a.total - b.total,
  total: (a, b) => a.total - b.total,
  open_alerts: (a, b) => a.open_alerts - b.open_alerts,
  as_of: (a, b) => timeOf(a) - timeOf(b),
};

/** A sorted copy. Ties are always broken by patient id (A to Z) so the order is stable. */
export function sortPatients(patients: readonly PatientSummary[], sort: SortState): PatientSummary[] {
  const compare = ASCENDING[sort.key];
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...patients].sort((a, b) => sign * compare(a, b) || byId(a, b));
}

/** Clicking a column: same column flips the direction; a new column starts with its natural direction. */
export function nextSort(current: SortState, key: SortKey): SortState {
  if (current.key === key) {
    return { key, direction: current.direction === "asc" ? "desc" : "asc" };
  }
  return { key, direction: key === "id" ? "asc" : "desc" };
}

export const SORT_LABELS: Record<SortKey, string> = {
  id: "patient id",
  risk: "current risk",
  total: "score",
  open_alerts: "open alerts",
  as_of: "latest reading",
};

export function describeSort(sort: SortState): string {
  let order: string;
  if (sort.key === "id") {
    order = sort.direction === "asc" ? "A to Z" : "Z to A";
  } else if (sort.key === "as_of") {
    order = sort.direction === "desc" ? "newest first" : "oldest first";
  } else {
    order = sort.direction === "desc" ? "highest first" : "lowest first";
  }
  return `Patients sorted by ${SORT_LABELS[sort.key]} (${order})`;
}

/** One sentence for screen readers describing the risk distribution bar. */
export function describeDistribution(counts: Record<Level, number>): string {
  const total = LEVELS.reduce((sum, level) => sum + counts[level], 0);
  if (total === 0) {
    return "Risk distribution: no patients.";
  }
  const parts = LEVELS.filter((level) => counts[level] > 0).map(
    (level) => `${counts[level]} ${LEVEL_DISPLAY[level].text}`,
  );
  return `Risk distribution of ${total} patients: ${parts.join(", ")}.`;
}

/**
 * Ids of patients whose row changed between two loads of the list (new patients count
 * as changed). Nothing is "changed" on the first load.
 */
export function changedPatientIds(
  previous: readonly PatientSummary[] | null,
  next: readonly PatientSummary[],
): Set<string> {
  const changed = new Set<string>();
  if (previous === null) return changed;
  const before = new Map(previous.map((patient) => [patient.id, patient]));
  for (const patient of next) {
    const old = before.get(patient.id);
    if (
      !old ||
      old.level !== patient.level ||
      old.total !== patient.total ||
      old.complete !== patient.complete ||
      old.as_of !== patient.as_of ||
      old.open_alerts !== patient.open_alerts
    ) {
      changed.add(patient.id);
    }
  }
  return changed;
}
