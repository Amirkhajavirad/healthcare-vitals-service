import { useState } from "react";
import { acknowledgeAlert } from "../api/client";
import type { Alert } from "../api/types";
import { formatTime } from "../lib/format";
import { RiskBadge } from "./RiskBadge";
import { ScrollRegion } from "./ScrollRegion";

interface Props {
  alerts: Alert[];
  /** Called after an alert was acknowledged, so the parent can reload the list. */
  onChanged: () => void;
}

export function AlertHistory({ alerts, onChanged }: Props) {
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function acknowledge(alert: Alert) {
    setPendingId(alert.id);
    setError(null);
    try {
      await acknowledgeAlert(alert.id);
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not acknowledge the alert.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section aria-labelledby="alerts-heading">
      <h2 id="alerts-heading">Alert history</h2>
      {error && (
        <p role="alert" className="state state-error">
          {error}
        </p>
      )}
      {alerts.length === 0 ? (
        <p className="state">No alerts for this patient.</p>
      ) : (
        <div className="card table-card">
          <ScrollRegion label="Alert history table">
          <table className="table-nowrap">
            <caption>Alerts, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Triggered</th>
                <th scope="col">Level</th>
                <th scope="col">Score</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((alert) => (
                <tr key={alert.id}>
                  <th scope="row">{formatTime(alert.triggered_at)}</th>
                  <td>
                    <RiskBadge level={alert.level} />
                  </td>
                  <td>{alert.score}</td>
                  <td>
                    {alert.status === "open"
                      ? "Open"
                      : `Acknowledged ${alert.acknowledged_at ? formatTime(alert.acknowledged_at) : ""}`.trim()}
                  </td>
                  <td>
                    {alert.status === "open" && (
                      <button
                        type="button"
                        onClick={() => void acknowledge(alert)}
                        disabled={pendingId === alert.id}
                        aria-label={`Acknowledge ${alert.level} alert ${alert.id}`}
                      >
                        {pendingId === alert.id ? "Saving…" : "Acknowledge"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </ScrollRegion>
        </div>
      )}
    </section>
  );
}
