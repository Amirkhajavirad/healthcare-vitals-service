"""Response models for the read endpoints."""

from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import Query
from pydantic import BaseModel, ConfigDict

# Reusable pagination query parameters.
LimitQuery = Annotated[int, Query(ge=1, le=500, description="Page size (max 500)")]
OffsetQuery = Annotated[int, Query(ge=0, description="How many items to skip")]
HistoryLimitQuery = Annotated[
    int, Query(ge=1, le=1000, description="Most points to return, newest kept (max 1000)")
]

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


class ScoreHistoryPoint(BaseModel):
    time: datetime
    total: int
    level: Level
    complete: bool


class ThresholdsOut(BaseModel):
    """Lowest total for each level, read from app/config.py (so a chart never hard-codes them)."""

    medium_min: int
    high_min: int


class ScoreHistoryOut(BaseModel):
    patient_id: str
    thresholds: ThresholdsOut
    max_total: int  # highest total the scoring can produce, computed from config.py
    total_points: int  # distinct observation times in the database, before the limit
    limit: int
    points: list[ScoreHistoryPoint]  # oldest first


class BandOut(BaseModel):
    """Half-open interval [lower, upper) that gives `points`; null = unbounded."""

    lower: float | None
    upper: float | None
    points: int


class ScoredVitalOut(BaseModel):
    key: str
    name: str
    code: str  # LOINC of the Observation that carries the vital
    scored_component: str | None  # LOINC of the component that is scored (BP panel: systolic)
    unit: str  # UCUM
    bands: list[BandOut]


class ScoringConfigOut(BaseModel):
    vitals: list[ScoredVitalOut]
    thresholds: ThresholdsOut
    max_total: int
    max_reading_age_seconds: int  # older than this (vs the newest reading) = stale, not scored
    alert_levels: list[str]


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
