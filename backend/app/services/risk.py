"""Read scored vital readings from the database."""

from collections.abc import Sequence
from datetime import datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models
from app.config import SCORED_VITALS
from app.fhir.vitals import BP_PANEL, SYSTOLIC
from app.scoring import Reading

_KEY_BY_CODE = {vital.code: vital.key for vital in SCORED_VITALS}

# The blood pressure panel is scored by its SYSTOLIC component (as in NEWS2);
# _to_reading() below reads the systolic column for that reason.
BP_SCORED_COMPONENT = SYSTOLIC


def _to_reading(
    code: str, effective_at: datetime, value: Decimal | None, systolic: Decimal | None
) -> tuple[str, Reading] | None:
    """(vital key, Reading) for one observation row, or None if it has nothing to score.

    Shared by both queries below, so the current score and the score history
    always read the database the same way.
    """
    raw = systolic if code == BP_PANEL else value  # BP panel: score the systolic part
    if raw is None:
        return None
    return _KEY_BY_CODE[code], Reading(float(raw), effective_at)


def latest_readings(
    session: Session, patient_ids: Sequence[str] | None = None
) -> dict[str, dict[str, Reading]]:
    """{patient_id: {vital_key: Reading}} using ONE query for all patients.

    DISTINCT ON (patient_id, code) is a PostgreSQL feature: after sorting newest
    first, keep only the first row of each (patient, code) group. That gives
    "the latest value of every vital for every patient" without a loop of queries.
    """
    obs = models.Observation
    stmt = (
        select(obs.patient_id, obs.code, obs.effective_at, obs.value, obs.systolic)
        .where(obs.code.in_(list(_KEY_BY_CODE)))
        .distinct(obs.patient_id, obs.code)
        .order_by(obs.patient_id, obs.code, obs.effective_at.desc(), obs.id.desc())
    )
    if patient_ids is not None:
        stmt = stmt.where(obs.patient_id.in_(patient_ids))

    result: dict[str, dict[str, Reading]] = {}
    for patient_id, code, effective_at, value, systolic in session.execute(stmt):
        pair = _to_reading(code, effective_at, value, systolic)
        if pair is not None:
            result.setdefault(patient_id, {})[pair[0]] = pair[1]
    return result


def patient_readings(session: Session, patient_id: str) -> list[tuple[str, Reading]]:
    """Every scorable reading of ONE patient as (vital key, Reading), oldest first, in ONE query.

    Ties on time are ordered by id, matching the tie-break of latest_readings().
    """
    obs = models.Observation
    stmt = (
        select(obs.code, obs.effective_at, obs.value, obs.systolic)
        .where(obs.patient_id == patient_id, obs.code.in_(list(_KEY_BY_CODE)))
        .order_by(obs.effective_at, obs.id)
    )
    pairs = (_to_reading(*row) for row in session.execute(stmt))
    return [pair for pair in pairs if pair is not None]
