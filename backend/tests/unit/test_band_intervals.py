"""band_intervals(): config band tables -> explicit [lower, upper) intervals."""

import math

import pytest

from app.config import INF, SCORED_VITALS, ScoredVital
from app.scoring import BandInterval, band_intervals, points_for

# Made-up bands (not the real config) so the conversion is tested on its own.
MADE_UP = ((10.0, 2), (20.0, 0), (35.5, 1), (INF, 3))


def test_lower_bound_is_the_previous_upper_and_infinity_becomes_none() -> None:
    assert band_intervals(MADE_UP) == [
        BandInterval(None, 10.0, 2),
        BandInterval(10.0, 20.0, 0),
        BandInterval(20.0, 35.5, 1),
        BandInterval(35.5, None, 3),
    ]


def test_a_single_unbounded_band() -> None:
    assert band_intervals(((INF, 0),)) == [BandInterval(None, None, 0)]


@pytest.mark.parametrize("vital", SCORED_VITALS, ids=lambda v: v.key)
def test_intervals_agree_with_points_for_on_the_real_config(vital: ScoredVital) -> None:
    bands = vital.bands
    for band in band_intervals(bands):
        # the lower bound is inside the band (half-open), the upper bound is not
        if band.lower is not None:
            assert points_for(band.lower, bands) == band.points
        if band.upper is not None:
            assert points_for(math.nextafter(band.upper, -INF), bands) == band.points
