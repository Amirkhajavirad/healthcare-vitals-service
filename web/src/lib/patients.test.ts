import type { PatientSummary } from "../api/types";
import {
  DEFAULT_SORT,
  changedPatientIds,
  describeDistribution,
  describeSort,
  filterPatients,
  nextSort,
  sortPatients,
  summarize,
} from "./patients";

const p = (id: string, level: PatientSummary["level"], total: number, open_alerts = 0, as_of: string | null = null): PatientSummary => ({
  id, level, total, complete: true, as_of, open_alerts,
});

const patients: PatientSummary[] = [
  p("syn-010", "low", 2, 0, "2026-12-01T08:00:00Z"),
  p("syn-002", "high", 7, 1, "2026-12-01T10:00:00Z"),
  p("syn-001", "unknown", 0, 0, null),
  p("syn-004", "high", 9, 2, "2026-12-01T12:00:00Z"),
  p("syn-003", "medium", 5, 1, "2026-12-01T11:00:00Z"),
  p("syn-005", "low", 2, 0, "2026-12-01T09:00:00Z"),
];

const ids = (list: PatientSummary[]) => list.map((x) => x.id);

describe("summarize", () => {
  it("counts patients per level, open alerts and the newest data time", () => {
    const stats = summarize(patients);
    expect(stats.counts).toEqual({ high: 2, medium: 1, low: 2, unknown: 1 });
    expect(stats.patients).toBe(6);
    expect(stats.openAlerts).toBe(4);
    expect(stats.latestDataTime).toBe("2026-12-01T12:00:00Z");
  });

  it("handles an empty list and patients without readings", () => {
    expect(summarize([])).toEqual({
      counts: { high: 0, medium: 0, low: 0, unknown: 0 }, patients: 0, openAlerts: 0, latestDataTime: null,
    });
    expect(summarize([p("a", "unknown", 0)]).latestDataTime).toBeNull();
  });
});

describe("filterPatients", () => {
  it("searches the id case-insensitively and ignores surrounding spaces", () => {
    expect(ids(filterPatients(patients, "  SYN-00 ", new Set()))).toEqual(["syn-002", "syn-001", "syn-004", "syn-003", "syn-005"]);
    expect(ids(filterPatients(patients, "004", new Set()))).toEqual(["syn-004"]);
    expect(filterPatients(patients, "nobody", new Set())).toEqual([]);
  });

  it("keeps only the selected levels; no selection means all levels", () => {
    expect(filterPatients(patients, "", new Set())).toHaveLength(6);
    expect(ids(filterPatients(patients, "", new Set(["high"] as const)))).toEqual(["syn-002", "syn-004"]);
    expect(ids(filterPatients(patients, "", new Set(["medium", "unknown"] as const)))).toEqual(["syn-001", "syn-003"]);
  });

  it("combines search and level filter", () => {
    expect(ids(filterPatients(patients, "002", new Set(["low"] as const)))).toEqual([]);
  });
});

describe("sortPatients", () => {
  it("defaults to the API order: level, then score (both highest first), then id", () => {
    expect(DEFAULT_SORT).toEqual({ key: "risk", direction: "desc" });
    expect(ids(sortPatients(patients, DEFAULT_SORT))).toEqual([
      "syn-004", "syn-002", "syn-003", "syn-005", "syn-010", "syn-001",
    ]);
  });

  it("sorts ids naturally and breaks ties by id", () => {
    expect(ids(sortPatients(patients, { key: "id", direction: "asc" }))[5]).toBe("syn-010");
    expect(ids(sortPatients(patients, { key: "total", direction: "asc" })).slice(0, 3)).toEqual(["syn-001", "syn-005", "syn-010"]);
  });

  it("sorts by open alerts and by latest reading (no reading counts as oldest)", () => {
    expect(ids(sortPatients(patients, { key: "open_alerts", direction: "desc" })).slice(0, 3)).toEqual(["syn-004", "syn-002", "syn-003"]);
    expect(ids(sortPatients(patients, { key: "as_of", direction: "desc" }))).toEqual([
      "syn-004", "syn-003", "syn-002", "syn-005", "syn-010", "syn-001",
    ]);
  });

  it("does not modify the input", () => {
    const copy = [...patients];
    sortPatients(patients, { key: "id", direction: "asc" });
    expect(patients).toEqual(copy);
  });
});

describe("nextSort and describeSort", () => {
  it("flips the direction on the same column and starts a new column in its natural direction", () => {
    expect(nextSort(DEFAULT_SORT, "risk")).toEqual({ key: "risk", direction: "asc" });
    expect(nextSort(DEFAULT_SORT, "id")).toEqual({ key: "id", direction: "asc" });
    expect(nextSort(DEFAULT_SORT, "total")).toEqual({ key: "total", direction: "desc" });
  });

  it("describes the order in words for the table caption", () => {
    expect(describeSort(DEFAULT_SORT)).toBe("Patients sorted by current risk (highest first)");
    expect(describeSort({ key: "id", direction: "asc" })).toBe("Patients sorted by patient id (A to Z)");
    expect(describeSort({ key: "as_of", direction: "asc" })).toBe("Patients sorted by latest reading (oldest first)");
  });

  it("describes the distribution bar as text", () => {
    expect(describeDistribution({ high: 2, medium: 0, low: 3, unknown: 1 })).toBe(
      "Risk distribution of 6 patients: 2 High, 3 Low, 1 Unknown.",
    );
    expect(describeDistribution({ high: 0, medium: 0, low: 0, unknown: 0 })).toBe("Risk distribution: no patients.");
  });
});

describe("changedPatientIds", () => {
  const before = [p("a", "low", 1, 0, "2026-12-01T10:00:00Z"), p("b", "high", 8, 1, "2026-12-01T10:00:00Z")];

  it("finds nothing on the first load or when nothing changed", () => {
    expect(changedPatientIds(null, before).size).toBe(0);
    expect(changedPatientIds(before, before.map((x) => ({ ...x }))).size).toBe(0);
  });

  it("finds rows whose score, level, alerts or data time changed, and new patients", () => {
    const after = [
      p("a", "medium", 5, 0, "2026-12-01T10:00:00Z"),
      p("b", "high", 8, 1, "2026-12-01T12:00:00Z"),
      p("c", "low", 0, 0, null),
    ];
    expect([...changedPatientIds(before, after)].sort()).toEqual(["a", "b", "c"]);
    expect([...changedPatientIds(before, [before[0], { ...before[1], open_alerts: 2 }])]).toEqual(["b"]);
  });
});
