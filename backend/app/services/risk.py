"""Read the latest reading of each scored vital from the database."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models
from app.config import SCORED_VITALS
from app.fhir.vitals import BP_PANEL
from app.scoring import Reading

_KEY_BY_CODE = {vital.code: vital.key for vital in SCORED_VITALS}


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
        raw = systolic if code == BP_PANEL else value  # BP panel: score the systolic part
        if raw is None:
            continue
        result.setdefault(patient_id, {})[_KEY_BY_CODE[code]] = Reading(float(raw), effective_at)
    return result
