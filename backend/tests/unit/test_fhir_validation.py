"""Unit tests for FHIR Observation validation. No database needed."""

import copy
from typing import Any

import pytest
from pydantic import ValidationError

from app.fhir import vitals as v
from app.fhir.schemas import Observation
from tests import factories as f

VALID_BUILDERS = [
    pytest.param(f.heart_rate, v.HEART_RATE, id="heart-rate"),
    pytest.param(f.respiratory_rate, v.RESPIRATORY_RATE, id="respiratory-rate"),
    pytest.param(f.oxygen_saturation, v.OXYGEN_SATURATION, id="oxygen-saturation"),
    pytest.param(f.body_temperature, v.BODY_TEMPERATURE, id="temperature"),
    pytest.param(f.blood_pressure, v.BP_PANEL, id="blood-pressure"),
]


@pytest.mark.parametrize(("builder", "expected_code"), VALID_BUILDERS)
def test_valid_observation_is_accepted(builder: Any, expected_code: str) -> None:
    obs = Observation.model_validate(builder())
    assert obs.loinc_code == expected_code
    assert obs.patient_id == "p1"


def reject(payload: dict[str, Any], match: str) -> None:
    with pytest.raises(ValidationError, match=match):
        Observation.model_validate(payload)


# ---------- structure ----------


def test_rejects_wrong_resource_type() -> None:
    payload = f.heart_rate()
    payload["resourceType"] = "Patient"
    reject(payload, "resourceType")


def test_rejects_missing_id() -> None:
    payload = f.heart_rate()
    del payload["id"]
    reject(payload, "id")


@pytest.mark.parametrize("bad_id", ["", "has space", "slash/inside", "x" * 65])
def test_rejects_invalid_id(bad_id: str) -> None:
    reject(f.heart_rate(obs_id=bad_id), "id")


def test_rejects_unknown_status() -> None:
    payload = f.heart_rate()
    payload["status"] = "entered-in-error"
    reject(payload, "status")


def test_rejects_missing_subject() -> None:
    payload = f.heart_rate()
    del payload["subject"]
    reject(payload, "subject")


def test_rejects_subject_that_is_not_a_patient_reference() -> None:
    payload = f.heart_rate()
    payload["subject"] = {"reference": "Device/robot-1"}
    reject(payload, "reference")


def test_rejects_unknown_extra_field() -> None:
    payload = f.heart_rate()
    payload["valueQuantiy"] = {"value": 1}  # typo on purpose
    reject(payload, "valueQuantiy")


def test_rejects_empty_coding_list() -> None:
    payload = f.heart_rate()
    payload["code"] = {"coding": []}
    reject(payload, "coding")


def test_rejects_two_loinc_codings() -> None:
    payload = f.heart_rate()
    payload["code"]["coding"].append({"system": v.LOINC_SYSTEM, "code": v.RESPIRATORY_RATE})
    reject(payload, "exactly one coding")


def test_rejects_unsupported_loinc_code() -> None:
    payload = f.heart_rate()
    payload["code"]["coding"][0]["code"] = "1234-5"
    reject(payload, "unsupported LOINC code")


# ---------- time ----------


def test_rejects_timestamp_without_timezone() -> None:
    reject(f.heart_rate(when="2026-01-15T10:00:00"), "effectiveDateTime")


def test_rejects_timestamp_in_the_future() -> None:
    reject(f.heart_rate(when="2999-01-01T00:00:00Z"), "in the future")


def test_accepts_timezone_offsets() -> None:
    obs = Observation.model_validate(f.heart_rate(when="2026-01-15T11:00:00+01:00"))
    assert obs.effectiveDateTime.utcoffset() is not None


# ---------- units and ranges ----------


def test_rejects_wrong_ucum_unit() -> None:
    payload = f.body_temperature()
    payload["valueQuantity"]["code"] = "[degF]"
    reject(payload, "expected UCUM unit")


def test_rejects_non_ucum_system() -> None:
    payload = f.heart_rate()
    payload["valueQuantity"]["system"] = "http://example.org/units"
    reject(payload, "system")


@pytest.mark.parametrize(
    ("builder", "bad_value"),
    [
        (f.heart_rate, 19),
        (f.heart_rate, 251),
        (f.respiratory_rate, 3),
        (f.respiratory_rate, 61),
        (f.oxygen_saturation, 49),
        (f.oxygen_saturation, 101),
        (f.body_temperature, 29.9),
        (f.body_temperature, 45.1),
    ],
)
def test_rejects_out_of_range_values(builder: Any, bad_value: float) -> None:
    reject(builder(bad_value), "outside the plausible range")


@pytest.mark.parametrize(
    ("builder", "edge_value"),
    [
        (f.heart_rate, 20),
        (f.heart_rate, 250),
        (f.oxygen_saturation, 50),
        (f.oxygen_saturation, 100),
        (f.body_temperature, 30.0),
        (f.body_temperature, 45.0),
    ],
)
def test_accepts_boundary_values(builder: Any, edge_value: float) -> None:
    Observation.model_validate(builder(edge_value))


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf")])
def test_rejects_nan_and_infinity(bad: float) -> None:
    reject(f.heart_rate(bad), "value")


# ---------- shape rules per vital ----------


def test_simple_vital_requires_value_quantity() -> None:
    payload = f.heart_rate()
    del payload["valueQuantity"]
    reject(payload, "valueQuantity")


def test_simple_vital_rejects_components() -> None:
    payload = f.heart_rate()
    payload["component"] = f.blood_pressure()["component"]
    reject(payload, "not 'component'")


def test_blood_pressure_rejects_value_quantity() -> None:
    payload = f.blood_pressure()
    payload["valueQuantity"] = f.heart_rate()["valueQuantity"]
    reject(payload, "not 'valueQuantity'")


def test_blood_pressure_needs_both_components() -> None:
    payload = f.blood_pressure()
    payload["component"] = payload["component"][:1]
    reject(payload, "exactly one systolic")


def test_blood_pressure_rejects_duplicate_systolic() -> None:
    payload = f.blood_pressure()
    payload["component"][1] = copy.deepcopy(payload["component"][0])
    reject(payload, "exactly one systolic")


def test_blood_pressure_rejects_diastolic_not_below_systolic() -> None:
    reject(f.blood_pressure(systolic=80, diastolic=80), "greater than diastolic")
    reject(f.blood_pressure(systolic=70, diastolic=90), "greater than diastolic")


def test_blood_pressure_component_out_of_range() -> None:
    reject(f.blood_pressure(systolic=301, diastolic=80), "systolic")
    reject(f.blood_pressure(systolic=120, diastolic=19), "diastolic")
