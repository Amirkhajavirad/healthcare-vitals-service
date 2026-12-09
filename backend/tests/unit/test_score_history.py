"""Unit tests for the score history. Plain readings in, plain points out (no database)."""

from datetime import UTC, datetime, timedelta

import pytest

from app.config import MAX_READING_AGE, SCORED_VITALS
from app.scoring import Reading, max_possible_total, score_history, score_vitals

T0 = datetime(2026, 1, 15, 10, 0, tzinfo=UTC)
HOUR = timedelta(hours=1)

NORMAL = {
    "respiratory_rate": 16,
    "oxygen_saturation": 97,
    "systolic_bp": 120,
    "heart_rate": 70,
    "temperature": 36.8,
}


def at(when: datetime, values: dict[str, float]) -> list[tuple[str, Reading]]:
    return [(key, Reading(value, when)) for key, value in values.items()]


def test_no_readings_gives_no_points() -> None:
    history = score_history([])
    assert history.points == []
    assert history.total_points == 0


def test_one_point_per_distinct_time_oldest_first_even_if_input_is_unsorted() -> None:
    readings = at(T0 + 2 * HOUR, NORMAL) + at(T0, NORMAL) + at(T0 + HOUR, {"heart_rate": 72})
    history = score_history(readings)
    assert [p.time for p in history.points] == [T0, T0 + HOUR, T0 + 2 * HOUR]
    assert history.total_points == 3


def test_each_point_uses_only_readings_up_to_its_time() -> None:
    readings = at(T0, NORMAL) + at(T0 + HOUR, {"heart_rate": 125})  # 125 -> 2 points
    first, second = score_history(readings).points
    assert (first.total, first.level, first.complete) == (0, "low", True)
    # the other four vitals are carried forward from T0 (1 hour old, not stale)
    assert (second.total, second.level, second.complete) == (2, "low", True)


def test_older_readings_become_stale_at_later_points() -> None:
    later = T0 + MAX_READING_AGE + HOUR
    readings = at(T0, NORMAL) + at(later, {"heart_rate": 125})
    last = score_history(readings).points[-1]
    # only the heart rate is recent enough to count
    assert (last.total, last.complete) == (2, False)


def test_missing_vitals_make_a_point_incomplete() -> None:
    (point,) = score_history(at(T0, {"heart_rate": 70})).points
    assert (point.total, point.level, point.complete) == (0, "low", False)


def test_at_equal_times_the_later_reading_of_a_vital_wins() -> None:
    readings = at(T0, NORMAL) + [("heart_rate", Reading(125, T0))]
    (point,) = score_history(readings).points
    assert point.total == 2


def test_limit_keeps_the_newest_points_and_reports_the_full_count() -> None:
    readings = [r for i in range(5) for r in at(T0 + i * HOUR, NORMAL)]
    history = score_history(readings, limit=2)
    assert [p.time for p in history.points] == [T0 + 3 * HOUR, T0 + 4 * HOUR]
    assert history.total_points == 5
    assert len(score_history(readings, limit=50).points) == 5


def test_limit_does_not_change_the_values_of_the_kept_points() -> None:
    # The kept point still sees the older readings that are not returned.
    readings = at(T0, NORMAL) + at(T0 + HOUR, {"heart_rate": 125})  # 125 -> 2 points
    readings += at(T0 + 2 * HOUR, {"temperature": 38.4})  # 38.4 -> 1 point
    full = score_history(readings).points
    assert score_history(readings, limit=1).points == full[-1:]
    assert (full[-1].total, full[-1].complete) == (3, True)


@pytest.mark.parametrize("bad", [0, -1])
def test_limit_must_be_positive(bad: int) -> None:
    with pytest.raises(ValueError, match="limit"):
        score_history(at(T0, NORMAL), limit=bad)


def test_last_point_equals_the_current_score() -> None:
    readings = (
        at(T0, NORMAL)
        + at(T0 + 2 * HOUR, {"heart_rate": 115, "respiratory_rate": 22})
        + at(T0 + 9 * HOUR, {"oxygen_saturation": 93, "temperature": 38.4})
    )
    latest: dict[str, Reading] = {}
    for key, reading in sorted(readings, key=lambda pair: pair[1].observed_at):
        latest[key] = reading
    current = score_vitals(latest)
    last = score_history(readings).points[-1]
    assert (last.time, last.total, last.level, last.complete) == (
        current.as_of,
        current.total,
        current.level,
        current.complete,
    )


def test_max_possible_total_is_the_sum_of_the_highest_bands() -> None:
    expected = sum(max(points for _, points in vital.bands) for vital in SCORED_VITALS)
    assert max_possible_total() == expected
    assert max_possible_total() == 15  # what the README documents


def test_max_possible_total_is_actually_reachable() -> None:
    worst = {
        "respiratory_rate": 5,
        "oxygen_saturation": 85,
        "systolic_bp": 80,
        "heart_rate": 35,
        "temperature": 34.0,
    }
    assert score_vitals(dict(at(T0, worst))).total == max_possible_total()
