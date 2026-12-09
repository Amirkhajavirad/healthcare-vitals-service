"""Read-only view of the scoring configuration, so a client can explain a score
(e.g. draw the bands on a chart) without keeping its own copy of the numbers.

Everything is read from app/config.py at request time; nothing is repeated here.
"""

from dataclasses import asdict

from fastapi import APIRouter

from app.api.v1.schemas import BandOut, ScoredVitalOut, ScoringConfigOut, ThresholdsOut
from app.config import (
    ALERT_LEVELS,
    LEVEL_HIGH_MIN,
    LEVEL_MEDIUM_MIN,
    MAX_READING_AGE,
    SCORED_VITALS,
)
from app.fhir.vitals import BP_PANEL
from app.scoring import band_intervals, max_possible_total
from app.services.risk import BP_SCORED_COMPONENT

router = APIRouter(prefix="/scoring", tags=["scoring"])


@router.get("/config", response_model=ScoringConfigOut)
def get_scoring_config() -> ScoringConfigOut:
    """Scoring bands per vital, level thresholds, maximum total and maximum reading age.

    Bands are half-open intervals [lower, upper); `null` means unbounded.
    NOT CLINICALLY VALIDATED: a simplified score inspired by NEWS2 (see the README).
    """
    return ScoringConfigOut(
        vitals=[
            ScoredVitalOut(
                key=vital.key,
                name=vital.name,
                code=vital.code,
                scored_component=BP_SCORED_COMPONENT if vital.code == BP_PANEL else None,
                unit=vital.unit,
                bands=[BandOut(**asdict(band)) for band in band_intervals(vital.bands)],
            )
            for vital in SCORED_VITALS
        ],
        thresholds=ThresholdsOut(medium_min=LEVEL_MEDIUM_MIN, high_min=LEVEL_HIGH_MIN),
        max_total=max_possible_total(),
        max_reading_age_seconds=int(MAX_READING_AGE.total_seconds()),
        alert_levels=list(ALERT_LEVELS),
    )
