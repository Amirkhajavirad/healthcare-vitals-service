import { useCallback, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { getScore, getScoreHistory, getScoringConfig, listAlerts, listObservations } from "../api/client";
import { AlertHistory } from "../components/AlertHistory";
import { ScoreBreakdown } from "../components/ScoreBreakdown";
import { ScoreHistoryChart } from "../components/ScoreHistoryChart";
import { UpdatedAt, useLiveRefreshMs } from "../components/Live";
import { ScoreSummary } from "../components/ScoreSummary";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { VitalChart } from "../components/VitalChart";
import { VitalTiles } from "../components/VitalTiles";
import { useApi } from "../hooks/useApi";
import { vitalForChart } from "../lib/bands";
import { CHARTS, toChartPoints } from "../lib/fhir";
import { buildVitalTiles } from "../lib/trend";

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
  const fetchHistory = useCallback(
    (signal: AbortSignal) => getScoreHistory(patientId, signal),
    [patientId],
  );

  // In live mode every part of the page polls the API on its own timer.
  const refreshMs = useLiveRefreshMs();
  const score = useApi(fetchScore, { refreshMs });
  const observations = useApi(fetchObservations, { refreshMs });
  const alerts = useApi(fetchAlerts, { refreshMs });
  const history = useApi(fetchHistory, { refreshMs });
  // The scoring bands do not change while the page is open: loaded once, never polled.
  const scoring = useApi(getScoringConfig);
  const updatedTimes = [score, observations, alerts, history].flatMap((part) =>
    part.updatedAt === null ? [] : [part.updatedAt],
  );
  const updatedAt = updatedTimes.length > 0 ? Math.max(...updatedTimes) : null;

  const items = useMemo(() => observations.data?.items ?? [], [observations.data]);
  const tiles = useMemo(() => buildVitalTiles(items), [items]);
  const alertItems = alerts.data?.items ?? [];

  return (
    <>
      <div className="page-meta">
        <Link to="/" className="back-link">
          <span aria-hidden="true">←</span> All patients
        </Link>
        <UpdatedAt time={updatedAt} />
      </div>

      {score.loading && !score.data && <LoadingState label="score" shape="hero" />}
      {score.error && <ErrorState error={score.error} onRetry={score.reload} />}
      {score.data && <ScoreSummary score={score.data} maxTotal={history.data?.max_total ?? null} />}

      <section aria-labelledby="history-heading">
        <h2 id="history-heading">Score over time</h2>
        {history.loading && !history.data && <LoadingState label="score history" shape="chart" />}
        {history.error && <ErrorState error={history.error} onRetry={history.reload} />}
        {history.data && <ScoreHistoryChart history={history.data} alerts={alertItems} />}
      </section>

      {observations.loading && !observations.data && <LoadingState label="readings" shape="charts" />}
      {observations.error && <ErrorState error={observations.error} onRetry={observations.reload} />}
      {observations.data && tiles.length > 0 && <VitalTiles tiles={tiles} />}

      <section aria-labelledby="charts-heading">
        <h2 id="charts-heading">Vital signs over time</h2>
        {observations.data &&
          (items.length === 0 ? (
            <EmptyState title="No readings for this patient." />
          ) : (
            <>
              {scoring.error && (
                <p className="note">
                  Score bands are not shown: the scoring configuration could not be loaded.
                </p>
              )}
              <div className="chart-grid">
                {CHARTS.map((chart) => (
                  <VitalChart
                    key={chart.id}
                    chart={chart}
                    points={toChartPoints(items, chart)}
                    alerts={alertItems}
                    scoring={vitalForChart(scoring.data, chart)}
                  />
                ))}
              </div>
            </>
          ))}
      </section>

      {score.data && <ScoreBreakdown score={score.data} />}

      {alerts.loading && !alerts.data && <LoadingState label="alerts" shape="table" />}
      {alerts.error && <ErrorState error={alerts.error} onRetry={alerts.reload} />}
      {alerts.data && <AlertHistory alerts={alerts.data.items} onChanged={alerts.reload} />}
    </>
  );
}
