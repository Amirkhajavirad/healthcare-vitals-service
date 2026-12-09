import { listPatients } from "../api/client";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { PatientList } from "../components/PatientList";
import { useApi } from "../hooks/useApi";

export function PatientListPage() {
  const { data, error, loading, reload } = useApi(listPatients);

  return (
    <>
      <h1>Patients</h1>
      {loading && !data && <LoadingState label="patients" />}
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
            <p className="muted">{data.total} patients</p>
            <PatientList patients={data.items} />
          </>
        ))}
    </>
  );
}
