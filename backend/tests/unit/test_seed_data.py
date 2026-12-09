"""Unit tests for the synthetic data generator (no database)."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.fhir import vitals as v
from app.fhir.schemas import Observation
from app.scoring import Reading, score_vitals
from app.seed_data import (
    DEFAULT_END,
    STEP_HOURS,
    generate_series,
    patient_id,
    profile_for,
)

KEY_BY_CODE = {
    v.HEART_RATE: "heart_rate",
    v.RESPIRATORY_RATE: "respiratory_rate",
    v.OXYGEN_SATURATION: "oxygen_saturation",
    v.BODY_TEMPERATURE: "temperature",
    v.BP_PANEL: "systolic_bp",
}


def score_patient_at_step(step: list[dict[str, Any]], pid: str):  # type: ignore[no-untyped-def]
    """Score one patient from one time step, using the same rule as the service."""
    readings: dict[str, Reading] = {}
    for obs in step:
        if obs["subject"]["reference"] != f"Patient/{pid}":
            continue
        code = obs["code"]["coding"][0]["code"]
        if code == v.BP_PANEL:
            value = next(
                c["valueQuantity"]["value"]
                for c in obs["component"]
                if c["code"]["coding"][0]["code"] == v.SYSTOLIC
            )
        else:
            value = obs["valueQuantity"]["value"]
        when = datetime.fromisoformat(obs["effectiveDateTime"].replace("Z", "+00:00"))
        readings[KEY_BY_CODE[code]] = Reading(float(value), when)
    return score_vitals(readings)


def test_same_seed_gives_identical_data() -> None:
    assert generate_series(5, seed=42) == generate_series(5, seed=42)


def test_different_seed_gives_different_data() -> None:
    assert generate_series(5, seed=42) != generate_series(5, seed=43)


def test_one_patients_data_does_not_depend_on_how_many_patients_are_generated() -> None:
    def of_patient(series: list[list[dict[str, Any]]], pid: str) -> list[dict[str, Any]]:
        return [o for step in series for o in step if o["subject"]["reference"] == f"Patient/{pid}"]

    small = of_patient(generate_series(2, 7), "syn-001")
    large = of_patient(generate_series(6, 7), "syn-001")
    assert small == large


def test_shape_and_counts() -> None:
    series = generate_series(3, seed=1, hours=48)
    assert len(series) == 48 // STEP_HOURS + 1
    assert all(len(step) == 3 * 5 for step in series)  # 3 patients x 5 observations
    ids = [o["id"] for step in series for o in step]
    assert len(ids) == len(set(ids))  # observation ids are unique


def test_last_step_is_the_requested_end_time() -> None:
    end = datetime(2026, 6, 1, 8, 0, tzinfo=UTC)
    series = generate_series(1, seed=1, hours=6, end=end)
    last_time = series[-1][0]["effectiveDateTime"]
    assert datetime.fromisoformat(last_time.replace("Z", "+00:00")) == end
    first_time = series[0][0]["effectiveDateTime"]
    assert datetime.fromisoformat(first_time.replace("Z", "+00:00")) == end - timedelta(hours=6)


def test_every_generated_observation_passes_fhir_validation() -> None:
    for step in generate_series(8, seed=42):
        for obs in step:
            Observation.model_validate(obs)


def test_default_end_is_in_the_past_so_validation_accepts_it() -> None:
    assert datetime.now(UTC) > DEFAULT_END


@pytest.mark.parametrize("seed", range(20))
def test_stable_patients_never_reach_medium_or_high(seed: int) -> None:
    series = generate_series(4, seed=seed)
    stable = [patient_id(i) for i in range(4) if profile_for(i) == "stable"]
    assert stable, "the profile cycle must contain stable patients"
    for pid in stable:
        for step in series:
            assert score_patient_at_step(step, pid).level == "low"


@pytest.mark.parametrize("seed", range(20))
def test_deteriorating_patients_start_low_and_end_high(seed: int) -> None:
    series = generate_series(4, seed=seed)
    sick = [patient_id(i) for i in range(4) if profile_for(i) == "deteriorating"]
    assert sick
    for pid in sick:
        assert score_patient_at_step(series[0], pid).level == "low"
        assert score_patient_at_step(series[-1], pid).level == "high"


def test_rejects_bad_arguments() -> None:
    with pytest.raises(ValueError):
        generate_series(0, seed=1)
    with pytest.raises(ValueError):
        generate_series(1, seed=1, hours=1)
