"""Helpers that build valid FHIR Observation dictionaries for tests.

SYNTHETIC DATA ONLY. Tests tweak a valid payload, so each test shows exactly
which single thing makes it invalid.
"""

from typing import Any

from app.fhir import vitals as v

DEFAULT_TIME = "2026-01-15T10:00:00Z"


def _concept(code: str, display: str) -> dict[str, Any]:
    return {"coding": [{"system": v.LOINC_SYSTEM, "code": code, "display": display}]}


def _quantity(value: float, unit_text: str, ucum: str) -> dict[str, Any]:
    return {"value": value, "unit": unit_text, "system": v.UCUM_SYSTEM, "code": ucum}


def _base(obs_id: str, patient: str, when: str) -> dict[str, Any]:
    return {
        "resourceType": "Observation",
        "id": obs_id,
        "status": "final",
        "subject": {"reference": f"Patient/{patient}"},
        "effectiveDateTime": when,
    }


def heart_rate(
    value: float = 72, *, obs_id: str = "obs-hr-1", patient: str = "p1", when: str = DEFAULT_TIME
) -> dict[str, Any]:
    return _base(obs_id, patient, when) | {
        "code": _concept(v.HEART_RATE, "Heart rate"),
        "valueQuantity": _quantity(value, "beats/minute", "/min"),
    }


def respiratory_rate(
    value: float = 16, *, obs_id: str = "obs-rr-1", patient: str = "p1", when: str = DEFAULT_TIME
) -> dict[str, Any]:
    return _base(obs_id, patient, when) | {
        "code": _concept(v.RESPIRATORY_RATE, "Respiratory rate"),
        "valueQuantity": _quantity(value, "breaths/minute", "/min"),
    }


def oxygen_saturation(
    value: float = 97, *, obs_id: str = "obs-spo2-1", patient: str = "p1", when: str = DEFAULT_TIME
) -> dict[str, Any]:
    return _base(obs_id, patient, when) | {
        "code": _concept(v.OXYGEN_SATURATION, "Oxygen saturation"),
        "valueQuantity": _quantity(value, "%", "%"),
    }


def body_temperature(
    value: float = 36.8,
    *,
    obs_id: str = "obs-temp-1",
    patient: str = "p1",
    when: str = DEFAULT_TIME,
) -> dict[str, Any]:
    return _base(obs_id, patient, when) | {
        "code": _concept(v.BODY_TEMPERATURE, "Body temperature"),
        "valueQuantity": _quantity(value, "degree Celsius", "Cel"),
    }


def blood_pressure(
    systolic: float = 120,
    diastolic: float = 80,
    *,
    obs_id: str = "obs-bp-1",
    patient: str = "p1",
    when: str = DEFAULT_TIME,
) -> dict[str, Any]:
    return _base(obs_id, patient, when) | {
        "code": _concept(v.BP_PANEL, "Blood pressure panel"),
        "component": [
            {
                "code": _concept(v.SYSTOLIC, "Systolic blood pressure"),
                "valueQuantity": _quantity(systolic, "mmHg", "mm[Hg]"),
            },
            {
                "code": _concept(v.DIASTOLIC, "Diastolic blood pressure"),
                "valueQuantity": _quantity(diastolic, "mmHg", "mm[Hg]"),
            },
        ],
    }
