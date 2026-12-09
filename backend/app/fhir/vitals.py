"""The single source of truth for which vital signs we support.

Validation (this week), scoring and charts (later weeks) all read from this
table, so a code, a unit or a plausible range is defined in exactly ONE place.

"Plausible range" is NOT a clinical normal range. It only rejects values that
are almost certainly data-entry or sensor errors (e.g. a heart rate of 900).
"""

from dataclasses import dataclass

LOINC_SYSTEM = "http://loinc.org"
UCUM_SYSTEM = "http://unitsofmeasure.org"

HEART_RATE = "8867-4"
RESPIRATORY_RATE = "9279-1"
OXYGEN_SATURATION = "59408-5"
BODY_TEMPERATURE = "8310-5"
BP_PANEL = "85354-9"
SYSTOLIC = "8480-6"
DIASTOLIC = "8462-4"


@dataclass(frozen=True)
class VitalSpec:
    code: str  # LOINC code
    name: str  # human-readable name used in error messages
    unit: str  # the one UCUM unit code we accept for this vital
    low: float  # smallest plausible value (inclusive)
    high: float  # largest plausible value (inclusive)


VITAL_SPECS: dict[str, VitalSpec] = {
    spec.code: spec
    for spec in (
        VitalSpec(HEART_RATE, "heart rate", "/min", 20, 250),
        VitalSpec(RESPIRATORY_RATE, "respiratory rate", "/min", 4, 60),
        VitalSpec(OXYGEN_SATURATION, "oxygen saturation", "%", 50, 100),
        VitalSpec(BODY_TEMPERATURE, "body temperature", "Cel", 30.0, 45.0),
        VitalSpec(SYSTOLIC, "systolic blood pressure", "mm[Hg]", 40, 300),
        VitalSpec(DIASTOLIC, "diastolic blood pressure", "mm[Hg]", 20, 200),
    )
}

# Vitals that carry a single valueQuantity.
SIMPLE_VITAL_CODES = frozenset({HEART_RATE, RESPIRATORY_RATE, OXYGEN_SATURATION, BODY_TEMPERATURE})
