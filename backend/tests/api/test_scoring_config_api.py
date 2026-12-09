"""GET /api/v1/scoring/config returns the scoring configuration straight from app/config.py."""

import math
from typing import Any

from fastapi.testclient import TestClient

from app.config import (
    ALERT_LEVELS,
    LEVEL_HIGH_MIN,
    LEVEL_MEDIUM_MIN,
    MAX_READING_AGE,
    SCORED_VITALS,
)
from app.fhir.vitals import BP_PANEL, SYSTOLIC
from app.scoring import max_possible_total


def get_config(client: TestClient) -> dict[str, Any]:
    response = client.get("/api/v1/scoring/config")
    assert response.status_code == 200, response.text
    return response.json()


def test_one_entry_per_scored_vital_in_config_order(client: TestClient) -> None:
    body = get_config(client)
    assert [v["key"] for v in body["vitals"]] == [v.key for v in SCORED_VITALS]
    for out, vital in zip(body["vitals"], SCORED_VITALS, strict=True):
        assert (out["name"], out["code"], out["unit"]) == (vital.name, vital.code, vital.unit)


def test_bands_equal_the_config_tables(client: TestClient) -> None:
    for out, vital in zip(get_config(client)["vitals"], SCORED_VITALS, strict=True):
        uppers = [None if math.isinf(upper) else upper for upper, _ in vital.bands]
        assert [b["upper"] for b in out["bands"]] == uppers
        assert [b["lower"] for b in out["bands"]] == [None, *uppers[:-1]]
        assert [b["points"] for b in out["bands"]] == [points for _, points in vital.bands]


def test_only_the_blood_pressure_panel_names_a_scored_component(client: TestClient) -> None:
    components = {v["code"]: v["scored_component"] for v in get_config(client)["vitals"]}
    assert components[BP_PANEL] == SYSTOLIC
    assert [c for code, c in components.items() if code != BP_PANEL] == [None] * 4


def test_thresholds_maximum_age_and_alert_levels_come_from_the_config(client: TestClient) -> None:
    body = get_config(client)
    assert body["thresholds"] == {"medium_min": LEVEL_MEDIUM_MIN, "high_min": LEVEL_HIGH_MIN}
    assert body["max_total"] == max_possible_total()
    assert body["max_reading_age_seconds"] == MAX_READING_AGE.total_seconds()
    assert body["alert_levels"] == list(ALERT_LEVELS)


def test_the_response_is_plain_json_without_infinity(client: TestClient) -> None:
    response = client.get("/api/v1/scoring/config")
    assert "Infinity" not in response.text
