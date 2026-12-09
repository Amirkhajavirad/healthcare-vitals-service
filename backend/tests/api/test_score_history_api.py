"""GET /patients/{id}/score-history through the API, on a real PostgreSQL database."""

from typing import Any

from fastapi.testclient import TestClient

from app.config import LEVEL_HIGH_MIN, LEVEL_MEDIUM_MIN
from app.scoring import max_possible_total
from tests import factories as f

BATCH = "/api/v1/observations/batch"
T1 = "2026-01-15T10:00:00Z"
T2 = "2026-01-15T11:00:00Z"
T3 = "2026-01-15T12:00:00Z"
T_LATE = "2026-01-15T20:00:00Z"  # 8 hours after T3: earlier readings are stale


def ingest(client: TestClient, observations: list[dict[str, Any]]) -> None:
    response = client.post(BATCH, json={"observations": observations})
    assert response.status_code == 200, response.text


def history(client: TestClient, patient: str = "p1", **params: int) -> dict[str, Any]:
    response = client.get(f"/api/v1/patients/{patient}/score-history", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_unknown_patient_is_404(client: TestClient) -> None:
    response = client.get("/api/v1/patients/nobody/score-history")
    assert response.status_code == 404
    assert response.json()["detail"] == "Patient 'nobody' not found"


def test_thresholds_and_maximum_come_from_the_config(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.LOW))
    body = history(client)
    assert body["thresholds"] == {"medium_min": LEVEL_MEDIUM_MIN, "high_min": LEVEL_HIGH_MIN}
    assert body["max_total"] == max_possible_total()
    assert body["patient_id"] == "p1"
    assert body["limit"] == 500  # the default


def test_points_are_ordered_oldest_first_with_the_score_as_of_each_time(
    client: TestClient,
) -> None:
    ingest(client, f.vitals_set("p1", "c", T3, f.MEDIUM))
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    ingest(client, f.vitals_set("p1", "b", T2, f.LOW))
    body = history(client)
    assert [p["time"] for p in body["points"]] == [
        "2026-01-15T10:00:00Z",
        "2026-01-15T11:00:00Z",
        "2026-01-15T12:00:00Z",
    ]
    assert [(p["total"], p["level"], p["complete"]) for p in body["points"]] == [
        (12, "high", True),
        (0, "low", True),
        (5, "medium", True),
    ]
    assert body["total_points"] == 3


def test_limit_keeps_the_newest_points(client: TestClient) -> None:
    for tag, when in (("a", T1), ("b", T2), ("c", T3)):
        ingest(client, f.vitals_set("p1", tag, when, f.LOW))
    body = history(client, limit=2)
    assert [p["time"] for p in body["points"]] == ["2026-01-15T11:00:00Z", "2026-01-15T12:00:00Z"]
    assert (body["total_points"], body["limit"]) == (3, 2)


def test_limit_is_validated(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.LOW))
    for bad in (0, 1001):
        response = client.get("/api/v1/patients/p1/score-history", params={"limit": bad})
        assert response.status_code == 422
    assert history(client, limit=1000)["limit"] == 1000


def test_last_point_equals_the_current_score(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.HIGH))
    ingest(client, f.vitals_set("p1", "b", T2, f.MEDIUM))
    # Only one vital much later: the others become stale, the score is incomplete.
    ingest(client, [f.heart_rate(125, obs_id="late-hr", when=T_LATE)])
    last = history(client)["points"][-1]
    score = client.get("/api/v1/patients/p1/score").json()
    assert (last["total"], last["level"], last["complete"]) == (
        score["total"],
        score["level"],
        score["complete"],
    )
    assert last["time"] == score["as_of"]
    assert score["complete"] is False


def test_readings_at_different_times_each_add_a_point(client: TestClient) -> None:
    ingest(client, [f.heart_rate(72, obs_id="hr", when=T1)])
    ingest(client, [f.respiratory_rate(16, obs_id="rr", when=T2)])
    points = history(client)["points"]
    assert len(points) == 2
    assert all(p["complete"] is False for p in points)


def test_other_patients_are_not_mixed_in(client: TestClient) -> None:
    ingest(client, f.vitals_set("p1", "a", T1, f.LOW))
    ingest(client, f.vitals_set("p2", "a", T2, f.HIGH))
    body = history(client, "p1")
    assert [(p["time"], p["total"]) for p in body["points"]] == [("2026-01-15T10:00:00Z", 0)]
