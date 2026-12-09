from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, HTTPException
from sqlalchemy import ColumnElement, func, select

from app import models
from app.api.v1.deps import SessionDep
from app.api.v1.schemas import AlertOut, AlertPage, LimitQuery, OffsetQuery

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("", response_model=AlertPage)
def list_alerts(
    session: SessionDep,
    patient_id: str | None = None,
    severity: Literal["medium", "high"] | None = None,
    status: Literal["open", "acknowledged"] | None = None,
    limit: LimitQuery = 100,
    offset: OffsetQuery = 0,
) -> AlertPage:
    """Alerts, newest data first. All filters are optional and can be combined."""
    alert = models.Alert
    filters: list[ColumnElement[bool]] = []
    if patient_id is not None:
        filters.append(alert.patient_id == patient_id)
    if severity is not None:
        filters.append(alert.level == severity)
    if status is not None:
        filters.append(alert.status == status)

    total = session.execute(select(func.count()).select_from(alert).where(*filters)).scalar_one()
    rows = session.scalars(
        select(alert)
        .where(*filters)
        .order_by(alert.triggered_at.desc(), alert.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return AlertPage(
        items=[AlertOut.model_validate(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("/{alert_id}/acknowledge", response_model=AlertOut)
def acknowledge_alert(alert_id: int, session: SessionDep) -> AlertOut:
    """Mark an alert as acknowledged. Safe to repeat: an already-acknowledged
    alert is returned unchanged (and keeps its original acknowledgement time)."""
    alert = session.get(models.Alert, alert_id)
    if alert is None:
        raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found")
    if alert.status == "open":
        alert.status = "acknowledged"
        alert.acknowledged_at = datetime.now(UTC)
        session.commit()
    return AlertOut.model_validate(alert)
