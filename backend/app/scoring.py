"""The scoring function. Pure Python: no database, no clock, no randomness.

Because it is pure, every rule can be unit-tested with plain numbers.

"As of" time: instead of the wall clock we use the patient's NEWEST reading as
"now". Results are therefore reproducible (important for synthetic, backdated
data and for tests). Trade-off: a patient nobody has measured for days is still
scored from their last readings, so the API returns `as_of` for the UI to show.
"""

import math
from collections.abc import Iterable, Mapping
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


@dataclass(frozen=True)
class BandInterval:
    """One scoring band as a half-open interval [lower, upper). None = no bound."""

    lower: float | None
    upper: float | None
    points: int


def band_intervals(bands: tuple[tuple[float, int], ...]) -> list[BandInterval]:
    """Turn a config band table ((upper_exclusive, points), ...) into explicit intervals.

    The lower bound of each band is the upper bound of the band before it; infinite
    bounds become None (JSON has no infinity). Same reading as points_for().
    """
    intervals: list[BandInterval] = []
    lower: float | None = None
    for upper, points in bands:
        finite_upper = None if math.isinf(upper) else upper
        intervals.append(BandInterval(lower, finite_upper, points))
        lower = finite_upper
    return intervals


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


def max_possible_total(vitals: tuple[ScoredVital, ...] = SCORED_VITALS) -> int:
    """Highest total score_vitals can return: the largest band of every vital, added up.

    Computed from the band tables in config.py, so it can never disagree with them.
    """
    return sum(max(points for _, points in vital.bands) for vital in vitals)


@dataclass(frozen=True)
class HistoryPoint:
    time: datetime
    total: int
    level: Level
    complete: bool


@dataclass(frozen=True)
class ScoreHistory:
    points: list[HistoryPoint]  # oldest first; at most `limit` of the newest
    total_points: int  # how many distinct observation times exist (before the limit)


def score_history(
    readings: Iterable[tuple[str, Reading]],
    limit: int | None = None,
    vitals: tuple[ScoredVital, ...] = SCORED_VITALS,
    max_age: timedelta = MAX_READING_AGE,
) -> ScoreHistory:
    """The score "as of" every distinct observation time T, using only readings at or before T.

    `readings` are (vital key, Reading) pairs. At equal times, a later pair wins
    (the caller passes them in id order, like the "latest reading" query does).
    Each point is exactly what score_vitals would return if the newest reading were
    at T, so the same rules apply: latest reading per vital, stale readings not
    scored, missing vitals make the point incomplete.

    One pass over the readings; score_vitals is called only for the points that
    are returned (the newest `limit`).
    """
    if limit is not None and limit < 1:
        raise ValueError("limit must be at least 1")
    ordered = sorted(readings, key=lambda pair: pair[1].observed_at)  # stable: keeps tie order
    times = sorted({reading.observed_at for _, reading in ordered})
    first_returned = 0 if limit is None else max(0, len(times) - limit)

    latest: dict[str, Reading] = {}
    points: list[HistoryPoint] = []
    next_reading = 0
    for index, time in enumerate(times):
        while next_reading < len(ordered) and ordered[next_reading][1].observed_at <= time:
            key, reading = ordered[next_reading]
            latest[key] = reading
            next_reading += 1
        if index >= first_returned:
            result = score_vitals(latest, vitals, max_age)
            points.append(HistoryPoint(time, result.total, result.level, result.complete))
    return ScoreHistory(points=points, total_points=len(times))
