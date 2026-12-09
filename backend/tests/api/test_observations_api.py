"""API tests against a real PostgreSQL database."""

from decimal import Decimal
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db import engine, get_session
from app.main import app
from app.models import Observation, Patient
from tests import factories as f

URL = "/api/v1/observations"
BATCH_URL = "/api/v1/observations/batch"


def count_rows(model: Any) -> int:
    with Session(engine) as session:
        return session.execute(select(func.count()).select_from(model)).scalar_one()


# ---------- health and docs ----------


def test_health_reports_database_up(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "up"}


def test_openapi_and_docs_are_served(client: TestClient) -> None:
    schema = client.get("/openapi.json")
    assert schema.status_code == 200
    paths = schema.json()["paths"]
    assert "/api/v1/observations" in paths
    assert "/api/v1/observations/batch" in paths
    assert "/api/v1/health" in paths
    assert client.get("/docs").status_code == 200


class BrokenSession:
    """Stands in for a database that is down (only used for the failure branch)."""

    def execute(self, *args: Any, **kwargs: Any) -> None:
        raise OperationalError("SELECT 1", {}, Exception("database is down"))


def test_health_reports_503_when_database_is_down(client: TestClient) -> None:
    app.dependency_overrides[get_session] = lambda: BrokenSession()
    try:
        response = client.get("/api/v1/health")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "down"}


# ---------- single ingestion ----------


def test_post_creates_observation_and_patient(client: TestClient) -> None:
    response = client.post(URL, json=f.heart_rate(72, obs_id="o1", patient="p1"))
    assert response.status_code == 201
    assert response.json() == {"id": "o1", "status": "created"}

    with Session(engine) as session:
        row = session.get(Observation, "o1")
        assert row is not None
        assert row.patient_id == "p1"
        assert row.code == "8867-4"
        assert row.value == Decimal("72")
        assert row.unit == "/min"
        assert row.systolic is None
        assert row.resource["id"] == "o1"  # raw JSON kept
        assert session.get(Patient, "p1") is not None  # patient auto-created


def test_blood_pressure_is_stored_as_two_normalized_values(client: TestClient) -> None:
    response = client.post(URL, json=f.blood_pressure(130, 85, obs_id="bp1"))
    assert response.status_code == 201
    with Session(engine) as session:
        row = session.get(Observation, "bp1")
        assert row is not None
        assert row.value is None
        assert (row.systolic, row.diastolic) == (Decimal("130"), Decimal("85"))
        assert row.unit == "mm[Hg]"


def test_same_observation_twice_is_idempotent(client: TestClient) -> None:
    payload = f.heart_rate(72, obs_id="o1")
    first = client.post(URL, json=payload)
    second = client.post(URL, json=payload)
    assert first.status_code == 201
    assert second.status_code == 200
    assert second.json() == {"id": "o1", "status": "duplicate"}
    assert count_rows(Observation) == 1


def test_same_content_in_different_key_order_is_still_a_duplicate(client: TestClient) -> None:
    payload = f.heart_rate(72, obs_id="o1")
    reordered = dict(reversed(list(payload.items())))
    assert client.post(URL, json=payload).status_code == 201
    assert client.post(URL, json=reordered).status_code == 200


def test_same_id_with_different_content_is_a_conflict(client: TestClient) -> None:
    assert client.post(URL, json=f.heart_rate(72, obs_id="o1")).status_code == 201
    response = client.post(URL, json=f.heart_rate(99, obs_id="o1"))
    assert response.status_code == 409
    assert "different content" in response.json()["detail"]
    with Session(engine) as session:
        stored = session.get(Observation, "o1")
        assert stored is not None
        assert stored.value == Decimal("72")  # original untouched


# ---------- rejections: each must be a clear 422 and store nothing ----------


def test_malformed_json_is_422(client: TestClient) -> None:
    response = client.post(URL, content=b"{not json", headers={"Content-Type": "application/json"})
    assert response.status_code == 422


def test_out_of_range_value_is_422_with_clear_message(client: TestClient) -> None:
    response = client.post(URL, json=f.heart_rate(900))
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "outside the plausible range" in detail[0]["msg"]
    assert "input" not in detail[0]  # we do not echo the submitted input
    assert count_rows(Observation) == 0


@pytest.mark.parametrize(
    ("mutate", "expected_text"),
    [
        (lambda p: p.pop("subject"), "subject"),
        (lambda p: p.update(resourceType="Patient"), "resourceType"),
        (lambda p: p["valueQuantity"].update(code="[degF]"), "expected UCUM unit"),
        (lambda p: p.update(effectiveDateTime="2026-01-15T10:00:00"), "effectiveDateTime"),
        (lambda p: p.update(id="bad id"), "id"),
    ],
)
def test_malformed_observations_are_rejected(
    client: TestClient, mutate: Any, expected_text: str
) -> None:
    payload = f.heart_rate()
    mutate(payload)
    response = client.post(URL, json=payload)
    assert response.status_code == 422
    assert expected_text in response.text
    assert count_rows(Observation) == 0


# ---------- batch ----------


def test_batch_creates_all_and_reports_counts(client: TestClient) -> None:
    body = {
        "observations": [
            f.heart_rate(70, obs_id="a"),
            f.respiratory_rate(16, obs_id="b"),
            f.blood_pressure(118, 76, obs_id="c"),
        ]
    }
    response = client.post(BATCH_URL, json=body)
    assert response.status_code == 200
    assert response.json()["created"] == 3
    assert response.json()["duplicates"] == 0
    assert count_rows(Observation) == 3
    assert count_rows(Patient) == 1  # all three belong to p1


def test_batch_with_a_repeat_inside_it_counts_the_duplicate(client: TestClient) -> None:
    obs = f.heart_rate(70, obs_id="a")
    response = client.post(BATCH_URL, json={"observations": [obs, obs]})
    assert response.status_code == 200
    assert (response.json()["created"], response.json()["duplicates"]) == (1, 1)
    assert count_rows(Observation) == 1


def test_batch_is_all_or_nothing_when_one_item_is_invalid(client: TestClient) -> None:
    body = {"observations": [f.heart_rate(70, obs_id="good"), f.heart_rate(900, obs_id="bad")]}
    response = client.post(BATCH_URL, json=body)
    assert response.status_code == 422
    # The error location points at the failing item (index 1).
    assert response.json()["detail"][0]["loc"][:3] == ["body", "observations", 1]
    assert count_rows(Observation) == 0


def test_batch_is_all_or_nothing_on_conflict(client: TestClient) -> None:
    assert client.post(URL, json=f.heart_rate(72, obs_id="existing")).status_code == 201
    body = {
        "observations": [
            f.heart_rate(70, obs_id="new-one"),
            f.heart_rate(99, obs_id="existing"),  # same id, different content
        ]
    }
    assert client.post(BATCH_URL, json=body).status_code == 409
    assert count_rows(Observation) == 1  # "new-one" was rolled back


def test_empty_batch_is_422(client: TestClient) -> None:
    assert client.post(BATCH_URL, json={"observations": []}).status_code == 422
