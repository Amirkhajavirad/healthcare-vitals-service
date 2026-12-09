import { useMemo, useState } from "react";
import { listPatients } from "../api/client";
import type { Level } from "../api/types";
import { PatientFilters } from "../components/PatientFilters";
import { PatientList } from "../components/PatientList";
import { RiskDistribution } from "../components/RiskDistribution";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { SummaryCards } from "../components/SummaryCards";
import { useApi } from "../hooks/useApi";
import { DEFAULT_SORT, filterPatients, nextSort, sortPatients, summarize, type SortKey } from "../lib/patients";

export function PatientListPage() {
  const { data, error, loading, reload } = useApi(listPatients);
  const [query, setQuery] = useState("");
  const [levels, setLevels] = useState<ReadonlySet<Level>>(new Set());
  const [sort, setSort] = useState(DEFAULT_SORT);

  const patients = useMemo(() => data?.items ?? [], [data]);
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
                <p className="result-count" aria-live="polite">
                  Showing {visible.length} of {data.total} patients
                </p>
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
                  />
                )}
              </div>
            </section>
          </>
        ))}
    </>
  );
}
