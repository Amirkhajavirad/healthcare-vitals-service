"""Score and alert behaviour through the API, on a real PostgreSQL database."""

from datetime import UTC, datetime
from typing import Any

from fastapi.testclient import TestClient

from tests import factories as f

BATCH = "/api/v1/observations/batch"
T1 = "2026-01-15T10:00:00Z"
T2 = "2026-01-15T11:00:00Z"
T3 = "2026-01-15T12:00:00Z"


def ingest(client: TestClient, observations: list[dict[str, Any]]) -> None:
    response = client.post(BATCH, json={"observations": observations})
    assert response.status_code == 200, response.text


def alerts(client: TestClient, **params: str) -> dict[str, Any]:
    response = client.get("/api/v1/alerts", params=params)
    assert response.status_code == 200
    return response.json()


def to_utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(UTC)


# ---------- score endpoint ----------


def test_score_endpoint_returns_total_level_and_breakdown(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.MEDIUM))
    body = client.get("/api/v1/patients/p1/score").json()
    assert (body["total"], body["level"], body["complete"]) == (5, "medium", True)
    assert body["patient_id"] == "p1"
    assert len(body["components"]) == 5
    hr = next(c for c in body["components"] if c["key"] == "heart_rate")
    assert (hr["status"], hr["value"], hr["points"]) == ("scored", 95.0, 1)


def test_score_uses_the_latest_reading_of_each_vital(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    ingest(client, f.vitals_set("p1", "b", T2, f.LOW))  # patient recovered
    body = client.get("/api/v1/patients/p1/score").json()
    assert (body["total"], body["level"]) == (0, "low")


def test_score_with_missing_vitals_is_flagged_incomplete(client: TestClient) -> None:
    assert client.post("/api/v1/observations", json=f.heart_rate(125)).status_code == 201
    body = client.get("/api/v1/patients/p1/score").json()
    assert body["total"] == 2
    assert body["complete"] is False
    statuses = {c["key"]: c["status"] for c in body["components"]}
    assert statuses["heart_rate"] == "scored"
    assert statuses["respiratory_rate"] == "missing"


def test_old_reading_is_reported_as_stale_and_not_scored(client: TestClient) -> None:
    ingest(client, [f.heart_rate(150, obs_id="old-hr", when="2026-01-15T00:00:00Z")])
    ingest(client, [f.respiratory_rate(16, obs_id="new-rr", when="2026-01-15T10:00:00Z")])
    body = client.get("/api/v1/patients/p1/score").json()
    statuses = {c["key"]: c["status"] for c in body["components"]}
    assert statuses["heart_rate"] == "stale"
    assert statuses["respiratory_rate"] == "scored"
    assert body["total"] == 0  # the 150 bpm reading was NOT counted


def test_score_for_unknown_patient_is_404(client: TestClient) -> None:
    assert client.get("/api/v1/patients/nobody/score").status_code == 404


# ---------- alert creation ----------


def test_low_score_creates_no_alert(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.LOW))
    assert alerts(client)["total"] == 0


def test_crossing_into_high_creates_one_open_alert(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    body = alerts(client)
    assert body["total"] == 1
    alert = body["items"][0]
    assert (alert["patient_id"], alert["level"], alert["score"], alert["status"]) == (
        "p1",
        "high",
        12,
        "open",
    )
    assert alert["acknowledged_at"] is None


def test_alert_records_the_data_time_that_triggered_it(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    alert = alerts(client)["items"][0]
    assert to_utc(alert["triggered_at"]) == to_utc(T1)


def test_no_duplicate_open_alert_for_same_patient_and_level(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    ingest(client, f.vitals_set("p1", "b", T2, f.HIGH))
    ingest(client, f.vitals_set("p1", "c", T3, f.HIGH))
    assert alerts(client, patient_id="p1", status="open")["total"] == 1


def test_resending_the_same_data_does_not_create_alerts(client: TestClient) -> None:
    batch = f.vitals_set("p1", "a", T1, f.HIGH)
    ingest(client, batch)
    ingest(client, batch)  # all duplicates
    assert alerts(client)["total"] == 1


def test_worsening_patient_gets_one_alert_per_level(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.LOW))
    assert alerts(client)["total"] == 0
    ingest(client, f.vitals_set("p1", "b", T2, f.MEDIUM))
    assert [a["level"] for a in alerts(client)["items"]] == ["medium"]
    ingest(client, f.vitals_set("p1", "c", T3, f.HIGH))
    assert {a["level"] for a in alerts(client)["items"]} == {"medium", "high"}
    assert alerts(client)["total"] == 2


def test_alerts_are_created_per_patient(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH) + f.vitals_set("p2", "a", T1, f.HIGH))
    assert alerts(client)["total"] == 2
    assert alerts(client, patient_id="p2")["total"] == 1


def test_an_invalid_batch_creates_no_alert(client: TestClient) -> None:
    bad = f.vitals_set("p1", "a", T1, f.HIGH) + [f.heart_rate(900, obs_id="bad")]
    assert client.post(BATCH, json={"observations": bad}).status_code == 422
    assert alerts(client)["total"] == 0


# ---------- acknowledge ----------


def test_acknowledge_closes_the_alert(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    alert_id = alerts(client)["items"][0]["id"]
    response = client.post(f"/api/v1/alerts/{alert_id}/acknowledge")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "acknowledged"
    assert body["acknowledged_at"] is not None
    assert alerts(client, status="open")["total"] == 0
    assert alerts(client, status="acknowledged")["total"] == 1


def test_acknowledging_twice_is_safe_and_keeps_the_first_time(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    alert_id = alerts(client)["items"][0]["id"]
    first = client.post(f"/api/v1/alerts/{alert_id}/acknowledge").json()
    second = client.post(f"/api/v1/alerts/{alert_id}/acknowledge")
    assert second.status_code == 200
    assert to_utc(second.json()["acknowledged_at"]) == to_utc(first["acknowledged_at"])


def test_acknowledge_unknown_alert_is_404(client: TestClient) -> None:
    assert client.post("/api/v1/alerts/999999/acknowledge").status_code == 404


def test_still_elevated_patient_gets_a_new_alert_after_acknowledgement(client: TestClient) -> None:
    """Documents a known limitation: acknowledging does not silence the patient.

    The next NEW reading that is still high opens a fresh alert (alert fatigue risk;
    a suppression window is listed under 'what I would do next' in the README).
    """
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    alert_id = alerts(client)["items"][0]["id"]
    client.post(f"/api/v1/alerts/{alert_id}/acknowledge")
    ingest(client, f.vitals_set("p1", "b", T2, f.HIGH))
    assert alerts(client, status="open")["total"] == 1
    assert alerts(client)["total"] == 2


# ---------- alert list filters and paging ----------


def test_alert_filters_by_severity_status_and_patient(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH) + f.vitals_set("p2", "a", T1, f.MEDIUM))
    assert alerts(client, severity="high")["total"] == 1
    assert alerts(client, severity="medium")["items"][0]["patient_id"] == "p2"
    assert alerts(client, status="acknowledged")["total"] == 0
    assert alerts(client, patient_id="nobody")["total"] == 0


def test_alert_paging(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH) + f.vitals_set("p2", "a", T1, f.HIGH))
    first = alerts(client, limit="1", offset="0")
    second = alerts(client, limit="1", offset="1")
    assert first["total"] == second["total"] == 2
    assert first["items"][0]["id"] != second["items"][0]["id"]


def test_alert_filter_values_are_validated(client: TestClient) -> None:
    assert client.get("/api/v1/alerts", params={"severity": "low"}).status_code == 422
    assert client.get("/api/v1/alerts", params={"status": "closed"}).status_code == 422
    assert client.get("/api/v1/alerts", params={"limit": "0"}).status_code == 422
