"""Synthetic vital-sign series generator. Pure Python: no database.

!!! SYNTHETIC DATA ONLY. These numbers are random, not real patients. !!!

Reproducibility: every patient has their OWN random generator, seeded from
(seed, patient index). So the same seed always gives the same data, and
patient 3's data does not change when you ask for 20 patients instead of 5.

Continuation (used by the live replay, app/simulate.py): each patient's generator
can keep going past the seeded series. Drift stays at its end value, so a patient
who deteriorated stays deteriorated, with fresh noise every step. Because the same
generator continues, the continuation is also reproducible per seed.

Demo seed (demo_series): the SAME trajectory, but the last DEMO_HOLD_BACK_HOURS are
not stored. The live replay then sends those held-back steps first, so the drift
(and the threshold crossings that open alerts) happens while the demo is watched.
Nothing reacts or predicts: it is the pre-generated trajectory released step by step.

Profiles (assigned by patient index, so every run contains each kind):
  stable         : values wobble around a healthy baseline
  mild           : drifts to a borderline state in the second half
  deteriorating  : drifts to a clearly abnormal state in the second half
"""

import random
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from itertools import islice
from typing import Any

from app.fhir import vitals as v

DEFAULT_END = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)  # fixed => reproducible
STEP_HOURS = 2
PROFILES = ("stable", "stable", "mild", "deteriorating")

# How far each vital moves by the END of the series, per profile
# (heart rate, respiratory rate, SpO2, temperature, systolic BP).
SHIFTS: dict[str, tuple[float, float, float, float, float]] = {
    "stable": (0, 0, 0, 0, 0),
    "mild": (30, 8, -3, 1.5, -20),
    "deteriorating": (48, 14, -8, 2.2, -45),
}
DRIFT_STARTS_AT = 0.4  # fraction of the series after which drift begins

# A demo seed leaves out the last 24 hours of the trajectory (12 steps of 2 hours):
# with the default 48 hours, that is the part where the drift happens.
DEMO_HOLD_BACK_HOURS = 24

# Standard deviation of the random noise per vital.
NOISE = (2.0, 0.8, 0.5, 0.1, 3.0)


def profile_for(index: int) -> str:
    return PROFILES[index % len(PROFILES)]


def patient_id(index: int) -> str:
    return f"syn-{index + 1:03d}"


def _clamp(value: float, code: str) -> float:
    spec = v.VITAL_SPECS[code]
    return min(max(value, spec.low), spec.high)


def _observation(
    obs_id: str, pid: str, when: datetime, code: str, display: str, **kwargs: Any
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "resourceType": "Observation",
        "id": obs_id,
        "status": "final",
        "code": {"coding": [{"system": v.LOINC_SYSTEM, "code": code, "display": display}]},
        "subject": {"reference": f"Patient/{pid}"},
        "effectiveDateTime": when.isoformat().replace("+00:00", "Z"),
    }
    body.update(kwargs)
    return body


def _quantity(value: float, unit_text: str, ucum: str) -> dict[str, Any]:
    return {"value": value, "unit": unit_text, "system": v.UCUM_SYSTEM, "code": ucum}


def _patient_steps(
    index: int, seed: int, n_steps: int, end: datetime
) -> Iterator[list[dict[str, Any]]]:
    """One patient's observations, one time step at a time, WITHOUT an end.

    Steps 0 .. n_steps-1 are the seeded series ending at `end`; later steps continue
    every STEP_HOURS after `end`. Callers take as many steps as they need.
    """
    rng = random.Random(seed * 100_003 + index)
    pid = patient_id(index)
    shift = SHIFTS[profile_for(index)]

    base_hr = rng.uniform(62, 82)
    base_rr = rng.uniform(13, 18)
    base_spo2 = rng.uniform(96.5, 99)
    base_temp = rng.uniform(36.4, 37.1)
    base_sbp = rng.uniform(112, 135)
    pulse_pressure = rng.uniform(35, 50)

    step = -1
    while True:
        step += 1
        when = end - timedelta(hours=STEP_HOURS * (n_steps - 1 - step))
        fraction = step / (n_steps - 1) if n_steps > 1 else 1.0
        drift = min(max((fraction - DRIFT_STARTS_AT) / (1 - DRIFT_STARTS_AT), 0.0), 1.0)

        hr = round(_clamp(base_hr + shift[0] * drift + rng.gauss(0, NOISE[0]), v.HEART_RATE))
        rr = round(_clamp(base_rr + shift[1] * drift + rng.gauss(0, NOISE[1]), v.RESPIRATORY_RATE))
        spo2 = round(
            _clamp(base_spo2 + shift[2] * drift + rng.gauss(0, NOISE[2]), v.OXYGEN_SATURATION)
        )
        temp = round(
            _clamp(base_temp + shift[3] * drift + rng.gauss(0, NOISE[3]), v.BODY_TEMPERATURE), 1
        )
        sbp = round(_clamp(base_sbp + shift[4] * drift + rng.gauss(0, NOISE[4]), v.SYSTOLIC))
        dbp = round(min(max(sbp - pulse_pressure, 20), sbp - 1))

        tag = f"{pid}-{{}}-{step:03d}"
        yield (
            [
                _observation(
                    tag.format("hr"),
                    pid,
                    when,
                    v.HEART_RATE,
                    "Heart rate",
                    valueQuantity=_quantity(hr, "beats/minute", "/min"),
                ),
                _observation(
                    tag.format("rr"),
                    pid,
                    when,
                    v.RESPIRATORY_RATE,
                    "Respiratory rate",
                    valueQuantity=_quantity(rr, "breaths/minute", "/min"),
                ),
                _observation(
                    tag.format("spo2"),
                    pid,
                    when,
                    v.OXYGEN_SATURATION,
                    "Oxygen saturation",
                    valueQuantity=_quantity(spo2, "%", "%"),
                ),
                _observation(
                    tag.format("temp"),
                    pid,
                    when,
                    v.BODY_TEMPERATURE,
                    "Body temperature",
                    valueQuantity=_quantity(temp, "degree Celsius", "Cel"),
                ),
                _observation(
                    tag.format("bp"),
                    pid,
                    when,
                    v.BP_PANEL,
                    "Blood pressure panel",
                    component=[
                        {
                            "code": {"coding": [{"system": v.LOINC_SYSTEM, "code": v.SYSTOLIC}]},
                            "valueQuantity": _quantity(sbp, "mmHg", "mm[Hg]"),
                        },
                        {
                            "code": {"coding": [{"system": v.LOINC_SYSTEM, "code": v.DIASTOLIC}]},
                            "valueQuantity": _quantity(dbp, "mmHg", "mm[Hg]"),
                        },
                    ],
                ),
            ]
        )


def _n_steps(hours: int) -> int:
    if hours < STEP_HOURS:
        raise ValueError(f"hours must be at least {STEP_HOURS}")
    return hours // STEP_HOURS + 1


def generate_series(
    n_patients: int, seed: int, hours: int = 48, end: datetime = DEFAULT_END
) -> list[list[dict[str, Any]]]:
    """Return a list of time steps; each step holds all observations at that time."""
    if n_patients < 1:
        raise ValueError("n_patients must be at least 1")
    n_steps = _n_steps(hours)
    per_patient = [
        list(islice(_patient_steps(i, seed, n_steps, end), n_steps)) for i in range(n_patients)
    ]
    return [
        [obs for patient_steps in per_patient for obs in patient_steps[step]]
        for step in range(n_steps)
    ]


def patient_steps(
    index: int, seed: int, hours: int = 48, end: datetime = DEFAULT_END
) -> Iterator[list[dict[str, Any]]]:
    """One patient's steps from the start of the seeded series, without an end."""
    return _patient_steps(index, seed, _n_steps(hours), end)


def demo_series(
    n_patients: int, seed: int, hours: int = 48, end: datetime = DEFAULT_END
) -> list[list[dict[str, Any]]]:
    """generate_series() WITHOUT its last DEMO_HOLD_BACK_HOURS (the live replay sends them).

    Same patients, same values and same ids as generate_series(); only fewer steps.
    """
    if hours <= DEMO_HOLD_BACK_HOURS:
        raise ValueError(
            f"a demo seed needs hours greater than {DEMO_HOLD_BACK_HOURS} (got {hours}), "
            f"because it holds back the last {DEMO_HOLD_BACK_HOURS} hours for the live replay"
        )
    held_back_steps = DEMO_HOLD_BACK_HOURS // STEP_HOURS
    return generate_series(n_patients, seed, hours, end)[:-held_back_steps]


def full_series(
    n_patients: int, seed: int, hours: int = 48, end: datetime = DEFAULT_END
) -> Iterator[list[dict[str, Any]]]:
    """All steps of all patients from the first seeded step on, without an end.

    The first steps equal generate_series(n_patients, seed, hours, end); after `end`
    the series continues every STEP_HOURS. The live replay skips the steps that are
    already stored. Pass the same arguments as the seed run.
    """
    if n_patients < 1:
        raise ValueError("n_patients must be at least 1")
    generators = [patient_steps(i, seed, hours, end) for i in range(n_patients)]
    while True:
        yield [obs for generator in generators for obs in next(generator)]
