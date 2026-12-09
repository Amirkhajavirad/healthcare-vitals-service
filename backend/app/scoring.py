"""The scoring function. Pure Python: no database, no clock, no randomness.

Because it is pure, every rule can be unit-tested with plain numbers.

"As of" time: instead of the wall clock we use the patient's NEWEST reading as
"now". Results are therefore reproducible (important for synthetic, backdated
data and for tests). Trade-off: a patient nobody has measured for days is still
scored from their last readings, so the API returns `as_of` for the UI to show.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal

from app.config import (
    LEVEL_HIGH_MIN,
    LEVEL_MEDIUM_MIN,
    MAX_READING_AGE,
    SCORED_VITALS,
    ScoredVital,
)

Level = Literal["low", "medium", "high", "unknown"]
Status = Literal["scored", "missing", "stale"]


@dataclass(frozen=True)
class Reading:
    value: float
    observed_at: datetime


@dataclass(frozen=True)
class ComponentScore:
    key: str
    name: str
    status: Status
    value: float | None
    points: int | None
    observed_at: datetime | None


@dataclass(frozen=True)
class ScoreResult:
    total: int
    level: Level
    complete: bool  # False => some vitals were missing/stale, so the total may UNDERestimate risk
    as_of: datetime | None
    components: list[ComponentScore]


def points_for(value: float, bands: tuple[tuple[float, int], ...]) -> int:
    for upper, points in bands:
        if value < upper:
            return points
    raise ValueError("bands must end with an infinite upper bound")


def level_for(total: int) -> Level:
    if total >= LEVEL_HIGH_MIN:
        return "high"
    if total >= LEVEL_MEDIUM_MIN:
        return "medium"
    return "low"


def score_vitals(
    readings: Mapping[str, Reading],
    vitals: tuple[ScoredVital, ...] = SCORED_VITALS,
    max_age: timedelta = MAX_READING_AGE,
) -> ScoreResult:
    """Score the latest reading of each vital. `readings` is keyed by vital key."""
    as_of = max((r.observed_at for r in readings.values()), default=None)

    components: list[ComponentScore] = []
    for vital in vitals:
        reading = readings.get(vital.key)
        if reading is None or as_of is None:
            components.append(ComponentScore(vital.key, vital.name, "missing", None, None, None))
        elif as_of - reading.observed_at > max_age:
            components.append(
                ComponentScore(
                    vital.key, vital.name, "stale", reading.value, None, reading.observed_at
                )
            )
        else:
            points = points_for(reading.value, vital.bands)
            components.append(
                ComponentScore(
                    vital.key, vital.name, "scored", reading.value, points, reading.observed_at
                )
            )

    scored = [c for c in components if c.status == "scored"]
    total = sum(c.points or 0 for c in scored)
    level: Level = level_for(total) if scored else "unknown"
    return ScoreResult(
        total=total,
        level=level,
        complete=len(scored) == len(vitals),
        as_of=as_of,
        components=components,
    )
