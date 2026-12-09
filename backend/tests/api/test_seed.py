"""The seed script's core function, run against a real PostgreSQL database."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import engine
from app.models import Alert
from app.seed import seed_database
from app.seed_data import patient_id, profile_for

STEPS = 48 // 2 + 1  # 25 time steps


def test_seed_creates_expected_rows_and_is_idempotent() -> None:
    with Session(engine) as session:
        first = seed_database(session, n_patients=4, seed=42)
    assert first.patients == 4
    assert first.observations_created == 4 * 5 * STEPS
    assert first.observations_duplicate == 0

    with Session(engine) as session:
        second = seed_database(session, n_patients=4, seed=42)
    assert second.observations_created == 0
    assert second.observations_duplicate == 4 * 5 * STEPS
    assert second.alerts == first.alerts  # re-running creates no extra alerts


def test_seed_raises_alerts_for_the_deteriorating_patient_only_among_these_four() -> None:
    with Session(engine) as session:
        seed_database(session, n_patients=4, seed=42)
        alerts = session.scalars(select(Alert)).all()

    sick = {patient_id(i) for i in range(4) if profile_for(i) == "deteriorating"}
    stable = {patient_id(i) for i in range(4) if profile_for(i) == "stable"}
    alerted = {a.patient_id for a in alerts}
    assert sick <= alerted
    assert not (stable & alerted)
    assert any(a.level == "high" and a.patient_id in sick for a in alerts)
