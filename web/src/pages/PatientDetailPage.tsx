import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { getScore, listAlerts, listObservations } from "../api/client";
import { AlertHistory } from "../components/AlertHistory";
import { RiskBadge } from "../components/RiskBadge";
import { ScoreBreakdown } from "../components/ScoreBreakdown";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { VitalChart } from "../components/VitalChart";
import { useApi } from "../hooks/useApi";
import { CHARTS, toChartPoints } from "../lib/fhir";

export function PatientDetailPage() {
  const { patientId = "" } = useParams();
  // `key` makes React start from a clean state when the patient changes, so the
  // previous patient's data can never be shown under the new patient's name.
  return <PatientDetail key={patientId} patientId={patientId} />;
}

function PatientDetail({ patientId }: { patientId: string }) {
  const fetchScore = useCallback((signal: AbortSignal) => getScore(patientId, signal), [patientId]);
  const fetchObservations = useCallback(
    (signal: AbortSignal) => listObservations(patientId, signal),
    [patientId],
  );
  const fetchAlerts = useCallback((signal: AbortSignal) => listAlerts(patientId, signal), [patientId]);

  const score = useApi(fetchScore);
  const observations = useApi(fetchObservations);
  const alerts = useApi(fetchAlerts);

  return (
    <>
      <p>
        <Link to="/">← All patients</Link>
      </p>
      <h1>
        Patient {patientId} {score.data && <RiskBadge level={score.data.level} />}
      </h1>

      {score.loading && !score.data && <LoadingState label="score" />}
      {score.error && <ErrorState error={score.error} onRetry={score.reload} />}
      {score.data && <ScoreBreakdown score={score.data} />}

      <section aria-labelledby="charts-heading">
        <h2 id="charts-heading">Vital signs over time</h2>
        {observations.loading && !observations.data && <LoadingState label="readings" />}
        {observations.error && <ErrorState error={observations.error} onRetry={observations.reload} />}
        {observations.data &&
          (observations.data.items.length === 0 ? (
            <EmptyState title="No readings for this patient." />
          ) : (
            <div className="chart-grid">
              {CHARTS.map((chart) => (
                <VitalChart
                  key={chart.id}
                  chart={chart}
                  points={toChartPoints(observations.data?.items ?? [], chart)}
                />
              ))}
            </div>
          ))}
      </section>

      {alerts.loading && !alerts.data && <LoadingState label="alerts" />}
      {alerts.error && <ErrorState error={alerts.error} onRetry={alerts.reload} />}
      {alerts.data && <AlertHistory alerts={alerts.data.items} onChanged={alerts.reload} />}
    </>
  );
}
