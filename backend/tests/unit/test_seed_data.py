"""Unit tests for the synthetic data generator (no database)."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.fhir import vitals as v
from app.fhir.schemas import Observation
from app.scoring import Reading, score_vitals
from app.seed_data import (
    DEFAULT_END,
    DEMO_HOLD_BACK_HOURS,
    STEP_HOURS,
    demo_series,
    full_series,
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


def test_seeded_series_is_unchanged_by_the_continuation_refactor() -> None:
    """Fingerprints recorded BEFORE the generator was made endless (for the live replay):
    existing databases seeded with the same arguments must get exactly the same data."""
    import hashlib
    import json

    expected = {
        (4, 42, 48): "90bef9694cf7456f4ae2506b361637c8711e742110383e2a4eadbb1de81b122d",
        (20, 42, 48): "d3845a5125ab8368b0b8f4759fbd28438fa419d3643ff09a9e7c8fb50bb486d3",
        (3, 7, 10): "4850c3f5dbcd9a6a82497df7e8f93c99a5cef7ea65262e76f9b47587871f6801",
    }
    for args, digest in expected.items():
        data = json.dumps(generate_series(*args), sort_keys=True).encode()
        assert hashlib.sha256(data).hexdigest() == digest, args


# ---------- demo seed and the endless series ----------


def test_demo_series_is_the_default_series_without_its_last_24_hours() -> None:
    full = generate_series(4, 42)
    demo = demo_series(4, 42)
    held_back = DEMO_HOLD_BACK_HOURS // STEP_HOURS
    assert demo == full[:-held_back]  # same values and ids, only fewer steps
    assert len(demo) == 25 - 12
    assert demo[-1][0]["effectiveDateTime"] == "2026-11-30T12:00:00Z"  # 24 h before the end


def test_demo_series_starts_everyone_below_medium_for_seed_42() -> None:
    """The point of the demo: nobody has crossed a threshold yet when the replay starts."""
    for pid_index in range(20):
        pid = patient_id(pid_index)
        result = score_patient_at_step(demo_series(20, 42)[-1], pid)
        assert result.level == "low", pid


@pytest.mark.parametrize("hours", [2, 10, 24])
def test_demo_series_needs_more_than_24_hours(hours: int) -> None:
    with pytest.raises(ValueError, match="needs hours greater than 24"):
        demo_series(4, 42, hours=hours)


def test_demo_series_with_26_hours_keeps_two_steps() -> None:
    assert len(demo_series(2, 42, hours=26)) == 2


def test_full_series_starts_with_the_seeded_steps_and_continues() -> None:
    from itertools import islice

    seeded = generate_series(3, 42)
    steps = list(islice(full_series(3, 42), len(seeded) + 2))
    assert steps[: len(seeded)] == seeded
    assert steps[len(seeded)][0]["effectiveDateTime"] == "2026-12-01T14:00:00Z"
    with pytest.raises(ValueError):
        next(full_series(0, 42))
