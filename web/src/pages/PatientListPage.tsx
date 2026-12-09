import { useEffect, useMemo, useRef, useState } from "react";
import { listPatients } from "../api/client";
import type { Level, PatientSummary } from "../api/types";
import { UpdatedAt, useLiveRefreshMs } from "../components/Live";
import { PatientFilters } from "../components/PatientFilters";
import { PatientList } from "../components/PatientList";
import { RiskDistribution } from "../components/RiskDistribution";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { SummaryCards } from "../components/SummaryCards";
import { useApi } from "../hooks/useApi";
import {
  DEFAULT_SORT,
  changedPatientIds,
  filterPatients,
  nextSort,
  sortPatients,
  summarize,
  type SortKey,
} from "../lib/patients";

/** How long a changed row stays highlighted after a live refresh. */
const HIGHLIGHT_MS = 2500;

export function PatientListPage() {
  const refreshMs = useLiveRefreshMs();
  const { data, error, loading, reload, updatedAt } = useApi(listPatients, { refreshMs });
  const [query, setQuery] = useState("");
  const [levels, setLevels] = useState<ReadonlySet<Level>>(new Set());
  const [sort, setSort] = useState(DEFAULT_SORT);

  const patients = useMemo(() => data?.items ?? [], [data]);

  // Compare each new response with the previous one to highlight rows that changed.
  const previousItems = useRef<PatientSummary[] | null>(null);
  const [changedIds, setChangedIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!data) return;
    const changed = changedPatientIds(previousItems.current, data.items);
    previousItems.current = data.items;
    if (changed.size === 0) return;
    setChangedIds(changed);
    const timer = setTimeout(() => setChangedIds(new Set()), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [data]);
  const stats = useMemo(() => summarize(patients), [patients]);
  const visible = useMemo(
    () => sortPatients(filterPatients(patients, query, levels), sort),
    [patients, query, levels, sort],
  );

  function toggleLevel(level: Level) {
    setLevels((previous) => {
      const next = new Set(previous);
      if (next.has(level)) {
        next.delete(level);
      } else {
        next.add(level);
      }
      return next;
    });
  }

  function clearFilters() {
    setQuery("");
    setLevels(new Set());
  }

  return (
    <>
      {loading && !data && <LoadingState label="patients" shape="list" />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data &&
        (data.items.length === 0 ? (
          <EmptyState title="No patients yet.">
            <p>
              Create synthetic patients with: <code>python -m app.seed --patients 20 --seed 42</code>{" "}
              (see the README).
            </p>
          </EmptyState>
        ) : (
          <>
            <SummaryCards stats={stats} />
            <RiskDistribution counts={stats.counts} />
            <section aria-labelledby="patients-heading">
              <div className="section-head">
                <h2 id="patients-heading">All patients</h2>
                <div className="section-meta">
                  <p className="result-count" aria-live="polite">
                    Showing {visible.length} of {data.total} patients
                  </p>
                  <UpdatedAt time={updatedAt} />
                </div>
              </div>
              <PatientFilters
                query={query}
                onQueryChange={setQuery}
                levels={levels}
                onToggleLevel={toggleLevel}
                onClearLevels={() => setLevels(new Set())}
                counts={stats.counts}
              />
              <div className="list-body">
                {visible.length === 0 ? (
                  <EmptyState title="No patients match your search or filters.">
                    <button type="button" onClick={clearFilters}>
                      Clear search and filters
                    </button>
                  </EmptyState>
                ) : (
                  <PatientList
                    patients={visible}
                    sort={sort}
                    onSort={(key: SortKey) => setSort((current) => nextSort(current, key))}
                    changedIds={changedIds}
                  />
                )}
              </div>
            </section>
          </>
        ))}
    </>
  );
}
