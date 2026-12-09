from dataclasses import asdict

from fastapi import APIRouter, HTTPException
from pydantic import AwareDatetime
from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session

from app import models
from app.api.v1.deps import SessionDep
from app.api.v1.schemas import (
    LimitQuery,
    ObservationPage,
    OffsetQuery,
    PatientPage,
    PatientSummary,
    ScoreOut,
)
from app.fhir.vitals import BP_PANEL, SIMPLE_VITAL_CODES
from app.scoring import score_vitals
from app.services.risk import latest_readings

router = APIRouter(prefix="/patients", tags=["patients"])

# Highest risk first; "unknown" (no usable data) last.
LEVEL_RANK = {"high": 3, "medium": 2, "low": 1, "unknown": 0}
SUPPORTED_CODES = SIMPLE_VITAL_CODES | {BP_PANEL}


def _require_patient(session: Session, patient_id: str) -> None:
    if session.get(models.Patient, patient_id) is None:
        raise HTTPException(status_code=404, detail=f"Patient '{patient_id}' not found")


@router.get("", response_model=PatientPage)
def list_patients(
    session: SessionDep, limit: LimitQuery = 100, offset: OffsetQuery = 0
) -> PatientPage:
    """Patients sorted by current risk (highest first), then by score, then by id.

    Scores are computed on the fly from the latest readings, using ONE query for
    all patients. Trade-off: sorting by risk needs every patient scored before
    paging, which is fine for hundreds of patients but not for millions.
    """
    patient_ids = list(session.scalars(select(models.Patient.id)))
    readings = latest_readings(session)
    # Explicit loop on purpose: dict(result) would treat the result object as a
    # mapping (it has a keys() method) instead of as rows of (patient_id, count).
    open_alerts: dict[str, int] = {
        patient_id: count
        for patient_id, count in session.execute(
            select(models.Alert.patient_id, func.count())
            .where(models.Alert.status == "open")
            .group_by(models.Alert.patient_id)
        )
    }

    summaries: list[PatientSummary] = []
    for patient_id in patient_ids:
        result = score_vitals(readings.get(patient_id, {}))
        summaries.append(
            PatientSummary(
                id=patient_id,
                level=result.level,
                total=result.total,
                complete=result.complete,
                as_of=result.as_of,
                open_alerts=open_alerts.get(patient_id, 0),
            )
        )
    summaries.sort(key=lambda s: (-LEVEL_RANK[s.level], -s.total, s.id))
    return PatientPage(
        items=summaries[offset : offset + limit], total=len(summaries), limit=limit, offset=offset
    )


@router.get("/{patient_id}/observations", response_model=ObservationPage)
def list_observations(
    patient_id: str,
    session: SessionDep,
    code: str | None = None,
    start: AwareDatetime | None = None,
    end: AwareDatetime | None = None,
    limit: LimitQuery = 100,
    offset: OffsetQuery = 0,
) -> ObservationPage:
    """FHIR Observations of one patient, newest first.

    `code` is a LOINC code. `start` and `end` are inclusive and must carry a
    timezone (e.g. 2026-01-15T10:00:00Z; a "+" offset must be sent as %2B).
    """
    _require_patient(session, patient_id)
    if code is not None and code not in SUPPORTED_CODES:
        raise HTTPException(
            status_code=422,
            detail=f"unsupported code '{code}'; supported: {', '.join(sorted(SUPPORTED_CODES))}",
        )
    if start is not None and end is not None and start > end:
        raise HTTPException(status_code=422, detail="'start' must not be after 'end'")

    obs = models.Observation
    filters: list[ColumnElement[bool]] = [obs.patient_id == patient_id]
    if code is not None:
        filters.append(obs.code == code)
    if start is not None:
        filters.append(obs.effective_at >= start)
    if end is not None:
        filters.append(obs.effective_at <= end)

    total = session.execute(select(func.count()).select_from(obs).where(*filters)).scalar_one()
    rows = session.scalars(
        select(obs)
        .where(*filters)
        .order_by(obs.effective_at.desc(), obs.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return ObservationPage(
        items=[row.resource for row in rows], total=total, limit=limit, offset=offset
    )


@router.get("/{patient_id}/score", response_model=ScoreOut)
def get_score(patient_id: str, session: SessionDep) -> ScoreOut:
    """Latest score with the contribution of every vital (the breakdown)."""
    _require_patient(session, patient_id)
    readings = latest_readings(session, [patient_id]).get(patient_id, {})
    result = score_vitals(readings)
    return ScoreOut(patient_id=patient_id, **asdict(result))
