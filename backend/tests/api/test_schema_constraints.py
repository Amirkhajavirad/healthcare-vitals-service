"""The database itself enforces key rules, even if application code has a bug."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.db import engine


def _insert_patient() -> None:
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO patients (id) VALUES ('p1')"))


def _insert_alert(level: str, status: str) -> None:
    with engine.begin() as conn:
        conn.execute(
            text("INSERT INTO alerts (patient_id, level, score, status) VALUES ('p1', :l, 5, :s)"),
            {"l": level, "s": status},
        )


def test_second_open_alert_for_same_patient_and_level_is_rejected() -> None:
    _insert_patient()
    _insert_alert("high", "open")
    with pytest.raises(IntegrityError):
        _insert_alert("high", "open")


def test_open_alert_of_another_level_is_allowed() -> None:
    _insert_patient()
    _insert_alert("high", "open")
    _insert_alert("medium", "open")


def test_acknowledged_alert_does_not_block_a_new_open_one() -> None:
    _insert_patient()
    _insert_alert("high", "acknowledged")
    _insert_alert("high", "open")
    _insert_alert("high", "acknowledged")  # many acknowledged ones are fine


def test_invalid_alert_level_is_rejected() -> None:
    _insert_patient()
    with pytest.raises(IntegrityError):
        _insert_alert("low", "open")


def test_observation_cannot_have_both_value_and_systolic() -> None:
    _insert_patient()
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO observations (id, patient_id, code, effective_at, value, unit, "
                "systolic, diastolic, resource, content_hash) "
                "VALUES ('x', 'p1', '8867-4', now(), 70, '/min', 120, 80, '{}', 'h')"
            )
        )


def test_observation_requires_an_existing_patient() -> None:
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO observations (id, patient_id, code, effective_at, value, unit, "
                "resource, content_hash) "
                "VALUES ('x', 'ghost', '8867-4', now(), 70, '/min', '{}', 'h')"
            )
        )
