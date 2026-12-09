"""Response models for the read endpoints."""

from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import Query
from pydantic import BaseModel, ConfigDict

# Reusable pagination query parameters.
LimitQuery = Annotated[int, Query(ge=1, le=500, description="Page size (max 500)")]
OffsetQuery = Annotated[int, Query(ge=0, description="How many items to skip")]

Level = Literal["low", "medium", "high", "unknown"]


class ComponentOut(BaseModel):
    key: str
    name: str
    status: Literal["scored", "missing", "stale"]
    value: float | None
    points: int | None
    observed_at: datetime | None


class ScoreOut(BaseModel):
    patient_id: str
    total: int
    level: Level
    # False = some vitals were missing or stale, so the total may UNDERestimate risk.
    complete: bool
    as_of: datetime | None
    components: list[ComponentOut]


class PatientSummary(BaseModel):
    id: str
    level: Level
    total: int
    complete: bool
    as_of: datetime | None
    open_alerts: int


class AlertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: str
    level: Literal["medium", "high"]
    score: int
    status: Literal["open", "acknowledged"]
    created_at: datetime
    triggered_at: datetime
    acknowledged_at: datetime | None


class _Page(BaseModel):
    total: int  # matches before pagination
    limit: int
    offset: int


class PatientPage(_Page):
    items: list[PatientSummary]


class ObservationPage(_Page):
    items: list[dict[str, Any]]  # the stored FHIR Observation resources


class AlertPage(_Page):
    items: list[AlertOut]
