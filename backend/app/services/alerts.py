"""Create alerts from the current score of a patient.

Rule: if a patient's level is medium or high and they have no OPEN alert at that
level, create one. "No duplicates" is guaranteed by the database: the partial
unique index (patient_id, level) WHERE status = 'open' plus ON CONFLICT DO
NOTHING. Two simultaneous requests therefore cannot create two open alerts.

Known behaviour (documented in the README): levels are independent. A patient
who goes medium -> high gets a second, high alert; the medium one stays open
until someone acknowledges it.
"""

from collections.abc import Iterable

from sqlalchemy import text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app import models
from app.config import ALERT_LEVELS
from app.scoring import score_vitals
from app.services.risk import latest_readings


def evaluate_patients(session: Session, patient_ids: Iterable[str]) -> list[int]:
    """Re-score the given patients from the database; return ids of NEW alerts."""
    ids = sorted(set(patient_ids))
    if not ids:
        return []
    readings = latest_readings(session, ids)

    created: list[int] = []
    for patient_id in ids:
        result = score_vitals(readings.get(patient_id, {}))
        if result.level not in ALERT_LEVELS:
            continue
        assert result.as_of is not None  # a level other than "unknown" implies readings
        alert_id = session.execute(
            pg_insert(models.Alert)
            .values(
                patient_id=patient_id,
                level=result.level,
                score=result.total,
                triggered_at=result.as_of,
            )
            .on_conflict_do_nothing(
                index_elements=["patient_id", "level"],
                index_where=text("status = 'open'"),
            )
            .returning(models.Alert.id)
        ).scalar_one_or_none()
        if alert_id is not None:
            created.append(alert_id)
    return created
