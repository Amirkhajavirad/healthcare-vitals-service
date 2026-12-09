"""Scoring configuration: the ONLY place where thresholds live.

!!! NOT A MEDICAL DEVICE. NOT CLINICALLY VALIDATED. SYNTHETIC DATA ONLY. !!!

The score is a SIMPLIFIED early-warning score inspired by the Royal College of
Physicians' NEWS2 chart. Compared with NEWS2 it deliberately leaves out:
  - level of consciousness / new confusion
  - supplemental oxygen (+2 points in NEWS2)
  - SpO2 "Scale 2" (for patients with hypercapnic respiratory failure)
  - the NEWS2 rule "a single parameter scoring 3 triggers a review"
So the numbers here must never be used for care decisions.

How a band table works
----------------------
Each vital has a list of (upper, points) pairs, checked from top to bottom:
    the first pair where  value < upper  gives the points.
Bands are therefore half-open intervals [previous upper, upper). This leaves no
gaps for non-integer values (a respiratory rate of 20.5 still lands in a band),
which a table written as "12-20" and "21-24" would not.
"""

from dataclasses import dataclass
from datetime import timedelta

from app.fhir.vitals import (
    BODY_TEMPERATURE,
    BP_PANEL,
    HEART_RATE,
    OXYGEN_SATURATION,
    RESPIRATORY_RATE,
)

INF = float("inf")


@dataclass(frozen=True)
class ScoredVital:
    key: str  # stable name used in API responses
    name: str  # human-readable label
    code: str  # LOINC of the Observation that carries this vital
    unit: str  # for display only
    bands: tuple[tuple[float, int], ...]  # (upper_exclusive, points)


SCORED_VITALS: tuple[ScoredVital, ...] = (
    ScoredVital(
        "respiratory_rate",
        "Respiratory rate",
        RESPIRATORY_RATE,
        "/min",
        (
            (9, 3),  # 8 or less
            (12, 1),  # 9-11
            (21, 0),  # 12-20
            (25, 2),  # 21-24
            (INF, 3),  # 25 or more
        ),
    ),
    ScoredVital(
        "oxygen_saturation",
        "Oxygen saturation",
        OXYGEN_SATURATION,
        "%",
        (
            (92, 3),  # 91 or less
            (94, 2),  # 92-93
            (96, 1),  # 94-95
            (INF, 0),  # 96 or more
        ),
    ),
    ScoredVital(
        # Blood pressure panel: only the SYSTOLIC value is scored (as in NEWS2).
        "systolic_bp",
        "Systolic blood pressure",
        BP_PANEL,
        "mm[Hg]",
        (
            (91, 3),  # 90 or less
            (101, 2),  # 91-100
            (111, 1),  # 101-110
            (220, 0),  # 111-219
            (INF, 3),  # 220 or more
        ),
    ),
    ScoredVital(
        "heart_rate",
        "Heart rate",
        HEART_RATE,
        "/min",
        (
            (41, 3),  # 40 or less
            (51, 1),  # 41-50
            (91, 0),  # 51-90
            (111, 1),  # 91-110
            (131, 2),  # 111-130
            (INF, 3),  # 131 or more
        ),
    ),
    ScoredVital(
        # Cut points sit at x.1 because temperature is recorded to 0.1 degrees:
        # NEWS2 "35.0 or less" == "below 35.1".
        "temperature",
        "Body temperature",
        BODY_TEMPERATURE,
        "Cel",
        (
            (35.1, 3),  # 35.0 or less
            (36.1, 1),  # 35.1-36.0
            (38.1, 0),  # 36.1-38.0
            (39.1, 1),  # 38.1-39.0
            (INF, 2),  # 39.1 or more
        ),
    ),
)

# Total score -> level. (NEWS2 uses 5+ as "urgent review" and 7+ as "emergency".)
LEVEL_MEDIUM_MIN = 5  # total 5-6  -> "medium"
LEVEL_HIGH_MIN = 7  # total 7+   -> "high"; below LEVEL_MEDIUM_MIN -> "low"

# Levels that create an alert.
ALERT_LEVELS = ("medium", "high")

# A reading older than this (compared with the patient's NEWEST reading) is
# shown but NOT scored, because a 2-day-old heart rate says nothing about "now".
MAX_READING_AGE = timedelta(hours=6)
