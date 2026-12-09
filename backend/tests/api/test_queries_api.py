"""Patient list and observation query endpoints, on a real PostgreSQL database."""

from typing import Any

from fastapi.testclient import TestClient

from app.fhir import vitals as v
from tests import factories as f

BATCH = "/api/v1/observations/batch"
T1, T2, T3 = "2026-01-15T10:00:00Z", "2026-01-15T11:00:00Z", "2026-01-15T12:00:00Z"


def ingest(client: TestClient, observations: list[dict[str, Any]]) -> None:
    assert client.post(BATCH, json={"observations": observations}).status_code == 200


# ---------- GET /patients ----------


def test_patients_are_sorted_by_risk_highest_first(client: TestClient) -> None:
    ingest(
        client,
        f.vitals_set("a-low", "x", T1, f.LOW)
        + f.vitals_set("b-high", "x", T1, f.HIGH)
        + f.vitals_set("c-medium", "x", T1, f.MEDIUM),
    )
    body = client.get("/api/v1/patients").json()
    assert [p["id"] for p in body["items"]] == ["b-high", "c-medium", "a-low"]
    assert [p["level"] for p in body["items"]] == ["high", "medium", "low"]
    assert [p["open_alerts"] for p in body["items"]] == [1, 1, 0]
    assert body["total"] == 3


def test_patients_with_equal_risk_are_ordered_by_id(client: TestClient) -> None:
    ingest(client, f.vitals_set("zed", "x", T1, f.LOW) + f.vitals_set("amy", "x", T1, f.LOW))
    assert [p["id"] for p in client.get("/api/v1/patients").json()["items"]] == ["amy", "zed"]


def test_patients_paging(client: TestClient) -> None:
    ingest(
        client,
        f.vitals_set("a-low", "x", T1, f.LOW)
        + f.vitals_set("b-high", "x", T1, f.HIGH)
        + f.vitals_set("c-medium", "x", T1, f.MEDIUM),
    )
    page = client.get("/api/v1/patients", params={"limit": 1, "offset": 1}).json()
    assert [p["id"] for p in page["items"]] == ["c-medium"]
    assert page["total"] == 3


def test_patient_list_is_empty_when_there_are_no_patients(client: TestClient) -> None:
    body = client.get("/api/v1/patients").json()
    assert body["items"] == []
    assert body["total"] == 0


# ---------- GET /patients/{id}/observations ----------


def seed_series(client: TestClient) -> None:
    ingest(
        client,
        [
            f.heart_rate(70, obs_id="hr1", when=T1),
            f.heart_rate(80, obs_id="hr2", when=T2),
            f.heart_rate(90, obs_id="hr3", when=T3),
            f.respiratory_rate(16, obs_id="rr1", when=T2),
            f.heart_rate(60, obs_id="other-patient", patient="p2", when=T2),
        ],
    )


def get_obs(client: TestClient, patient: str = "p1", **params: Any) -> Any:
    return client.get(f"/api/v1/patients/{patient}/observations", params=params)


def test_observations_are_returned_as_fhir_resources_newest_first(client: TestClient) -> None:
    seed_series(client)
    body = get_obs(client).json()
    assert body["total"] == 4  # p2's observation is not included
    assert all(item["resourceType"] == "Observation" for item in body["items"])
    times = [item["effectiveDateTime"] for item in body["items"]]
    assert times == sorted(times, reverse=True)


def test_observations_filter_by_code(client: TestClient) -> None:
    seed_series(client)
    body = get_obs(client, code=v.HEART_RATE).json()
    assert body["total"] == 3
    assert {item["code"]["coding"][0]["code"] for item in body["items"]} == {v.HEART_RATE}


def test_observations_filter_by_time_range_is_inclusive(client: TestClient) -> None:
    seed_series(client)
    body = get_obs(client, code=v.HEART_RATE, start=T2, end=T3).json()
    assert sorted(item["id"] for item in body["items"]) == ["hr2", "hr3"]
    assert get_obs(client, code=v.HEART_RATE, start=T3).json()["total"] == 1
    assert get_obs(client, code=v.HEART_RATE, end=T1).json()["total"] == 1


def test_observations_paging(client: TestClient) -> None:
    seed_series(client)
    first = get_obs(client, code=v.HEART_RATE, limit=2, offset=0).json()
    rest = get_obs(client, code=v.HEART_RATE, limit=2, offset=2).json()
    assert (len(first["items"]), len(rest["items"])) == (2, 1)
    assert first["total"] == rest["total"] == 3
    ids = [i["id"] for i in first["items"]] + [i["id"] for i in rest["items"]]
    assert sorted(ids) == ["hr1", "hr2", "hr3"]  # no overlap, nothing missing


def test_observations_unknown_patient_is_404(client: TestClient) -> None:
    assert get_obs(client, patient="nobody").status_code == 404


def test_observations_reject_bad_parameters(client: TestClient) -> None:
    seed_series(client)
    assert get_obs(client, code="1234-5").status_code == 422  # unsupported code
    assert get_obs(client, start="2026-01-15T10:00:00").status_code == 422  # no timezone
    assert get_obs(client, start=T3, end=T1).status_code == 422  # start after end
    assert get_obs(client, limit=0).status_code == 422
    assert get_obs(client, limit=501).status_code == 422
    assert get_obs(client, offset=-1).status_code == 422


def test_blood_pressure_resource_round_trips(client: TestClient) -> None:
    ingest(client, [f.blood_pressure(130, 85, obs_id="bp1", when=T1)])
    item = get_obs(client, code=v.BP_PANEL).json()["items"][0]
    systolic = next(c for c in item["component"] if c["code"]["coding"][0]["code"] == v.SYSTOLIC)
    assert systolic["valueQuantity"]["value"] == 130.0
