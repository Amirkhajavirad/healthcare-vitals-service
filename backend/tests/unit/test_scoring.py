"""Unit tests for the scoring rule. Plain numbers in, plain numbers out."""

from datetime import UTC, datetime, timedelta

import pytest

from app.config import (
    ALERT_LEVELS,
    LEVEL_HIGH_MIN,
    LEVEL_MEDIUM_MIN,
    MAX_READING_AGE,
    SCORED_VITALS,
)
from app.scoring import Reading, level_for, points_for, score_vitals

T0 = datetime(2026, 1, 15, 10, 0, tzinfo=UTC)
BANDS = {v.key: v.bands for v in SCORED_VITALS}
KEYS = [v.key for v in SCORED_VITALS]

NORMAL = {
    "respiratory_rate": 16,
    "oxygen_saturation": 97,
    "systolic_bp": 120,
    "heart_rate": 70,
    "temperature": 36.8,
}


def readings(values: dict[str, float], when: datetime = T0) -> dict[str, Reading]:
    return {key: Reading(value, when) for key, value in values.items()}


# ---------- configuration sanity ----------


@pytest.mark.parametrize("vital", SCORED_VITALS, ids=KEYS)
def test_bands_are_ascending_and_end_with_infinity(vital) -> None:  # type: ignore[no-untyped-def]
    uppers = [upper for upper, _ in vital.bands]
    assert uppers == sorted(uppers)
    assert uppers[-1] == float("inf")
    assert all(0 <= points <= 3 for _, points in vital.bands)


def test_levels_are_ordered() -> None:
    assert 0 < LEVEL_MEDIUM_MIN < LEVEL_HIGH_MIN
    assert set(ALERT_LEVELS) == {"medium", "high"}


# ---------- boundary values: both sides of every cut point ----------

BOUNDARY_CASES = [
    # respiratory rate: <=8:3, 9-11:1, 12-20:0, 21-24:2, >=25:3
    ("respiratory_rate", 8, 3),
    ("respiratory_rate", 8.9, 3),
    ("respiratory_rate", 9, 1),
    ("respiratory_rate", 11, 1),
    ("respiratory_rate", 12, 0),
    ("respiratory_rate", 20, 0),
    ("respiratory_rate", 20.5, 0),
    ("respiratory_rate", 21, 2),
    ("respiratory_rate", 24, 2),
    ("respiratory_rate", 25, 3),
    # SpO2: <=91:3, 92-93:2, 94-95:1, >=96:0
    ("oxygen_saturation", 91, 3),
    ("oxygen_saturation", 92, 2),
    ("oxygen_saturation", 93, 2),
    ("oxygen_saturation", 94, 1),
    ("oxygen_saturation", 95, 1),
    ("oxygen_saturation", 96, 0),
    # systolic BP: <=90:3, 91-100:2, 101-110:1, 111-219:0, >=220:3
    ("systolic_bp", 90, 3),
    ("systolic_bp", 91, 2),
    ("systolic_bp", 100, 2),
    ("systolic_bp", 101, 1),
    ("systolic_bp", 110, 1),
    ("systolic_bp", 111, 0),
    ("systolic_bp", 219, 0),
    ("systolic_bp", 220, 3),
    # heart rate: <=40:3, 41-50:1, 51-90:0, 91-110:1, 111-130:2, >=131:3
    ("heart_rate", 40, 3),
    ("heart_rate", 41, 1),
    ("heart_rate", 50, 1),
    ("heart_rate", 51, 0),
    ("heart_rate", 90, 0),
    ("heart_rate", 91, 1),
    ("heart_rate", 110, 1),
    ("heart_rate", 111, 2),
    ("heart_rate", 130, 2),
    ("heart_rate", 131, 3),
    # temperature: <=35.0:3, 35.1-36.0:1, 36.1-38.0:0, 38.1-39.0:1, >=39.1:2
    ("temperature", 35.0, 3),
    ("temperature", 35.1, 1),
    ("temperature", 36.0, 1),
    ("temperature", 36.1, 0),
    ("temperature", 38.0, 0),
    ("temperature", 38.1, 1),
    ("temperature", 39.0, 1),
    ("temperature", 39.1, 2),
]


@pytest.mark.parametrize(("key", "value", "expected"), BOUNDARY_CASES)
def test_points_at_band_boundaries(key: str, value: float, expected: int) -> None:
    assert points_for(value, BANDS[key]) == expected


@pytest.mark.parametrize(
    ("total", "expected"),
    [(0, "low"), (4, "low"), (5, "medium"), (6, "medium"), (7, "high"), (14, "high")],
)
def test_level_thresholds(total: int, expected: str) -> None:
    assert level_for(total) == expected


# ---------- whole-score behaviour ----------


def test_all_normal_vitals_score_zero_and_low() -> None:
    result = score_vitals(readings(NORMAL))
    assert (result.total, result.level, result.complete) == (0, "low", True)


def test_maximum_possible_score_is_the_sum_of_each_vitals_maximum() -> None:
    # Temperature scores 3 at the LOW end (hypothermia) and only 2 at the high end.
    worst = {
        "respiratory_rate": 30,
        "oxygen_saturation": 85,
        "systolic_bp": 80,
        "heart_rate": 150,
        "temperature": 34.0,
    }
    result = score_vitals(readings(worst))
    assert result.total == sum(max(p for _, p in v.bands) for v in SCORED_VITALS) == 15
    assert result.level == "high"


def test_breakdown_lists_every_vital_in_order_with_its_points() -> None:
    values = dict(NORMAL, heart_rate=120)  # 2 points
    result = score_vitals(readings(values))
    assert [c.key for c in result.components] == KEYS
    hr = next(c for c in result.components if c.key == "heart_rate")
    assert (hr.status, hr.value, hr.points) == ("scored", 120, 2)


def test_missing_vitals_are_flagged_and_only_present_ones_are_scored() -> None:
    result = score_vitals(readings({"heart_rate": 125}))  # 2 points, nothing else
    assert result.total == 2
    assert result.level == "low"
    assert result.complete is False
    statuses = {c.key: c.status for c in result.components}
    assert statuses["heart_rate"] == "scored"
    assert all(s == "missing" for k, s in statuses.items() if k != "heart_rate")


def test_no_readings_at_all_is_unknown_not_low() -> None:
    result = score_vitals({})
    assert (result.total, result.level, result.complete) == (0, "unknown", False)
    assert result.as_of is None


def test_old_reading_is_stale_and_not_counted() -> None:
    old = T0 - MAX_READING_AGE - timedelta(minutes=1)
    data = readings(NORMAL)
    data["heart_rate"] = Reading(150, old)  # would be 3 points if counted
    result = score_vitals(data)
    hr = next(c for c in result.components if c.key == "heart_rate")
    assert hr.status == "stale"
    assert hr.points is None
    assert result.total == 0
    assert result.complete is False


def test_reading_exactly_at_the_age_limit_is_still_scored() -> None:
    data = readings(NORMAL)
    data["heart_rate"] = Reading(150, T0 - MAX_READING_AGE)
    result = score_vitals(data)
    assert next(c for c in result.components if c.key == "heart_rate").status == "scored"
    assert result.total == 3


def test_as_of_is_the_newest_reading() -> None:
    data = readings(NORMAL)
    data["heart_rate"] = Reading(70, T0 + timedelta(hours=1))
    assert score_vitals(data).as_of == T0 + timedelta(hours=1)


# ---------- worsening trend ----------


def test_worsening_trend_raises_the_score_and_level_over_time() -> None:
    """A patient who gets steadily worse: low -> medium -> high."""
    snapshots = [
        dict(NORMAL),  # all normal
        dict(NORMAL, heart_rate=95, respiratory_rate=22),  # 1 + 2
        dict(
            NORMAL, heart_rate=95, respiratory_rate=22, oxygen_saturation=94, temperature=38.3
        ),  # 1 + 2 + 1 + 1
        dict(
            NORMAL,
            heart_rate=125,
            respiratory_rate=28,
            oxygen_saturation=89,
            temperature=38.5,
            systolic_bp=85,
        ),  # 2 + 3 + 3 + 1 + 3
    ]
    results = [
        score_vitals(readings(s, T0 + timedelta(hours=2 * i))) for i, s in enumerate(snapshots)
    ]
    totals = [r.total for r in results]
    levels = [r.level for r in results]
    assert totals == [0, 3, 5, 12]
    assert levels == ["low", "low", "medium", "high"]
    assert totals == sorted(totals)  # never goes down in this scenario
