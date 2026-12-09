"""Pydantic models for a strict SUBSET of the FHIR R4 Observation resource.

Design choices (so you can defend them):
- `extra="forbid"`: unknown fields are rejected instead of silently dropped.
  What we validate is exactly what we store.
- `AwareDatetime`: a timestamp without a timezone is ambiguous, so it is rejected.
- All clinical-shape checks live in ONE model validator at the bottom.
"""

from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.fhir.vitals import (
    BP_PANEL,
    DIASTOLIC,
    LOINC_SYSTEM,
    SIMPLE_VITAL_CODES,
    SYSTOLIC,
    VITAL_SPECS,
    VitalSpec,
)

# Allow a little clock drift between a device and the server.
MAX_CLOCK_SKEW = timedelta(minutes=5)

# FHIR "id" type: letters, digits, "-" and "." up to 64 characters.
FhirId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9\-.]{1,64}$")]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Coding(_Strict):
    system: str
    code: str
    display: str | None = None


class CodeableConcept(_Strict):
    coding: list[Coding] = Field(min_length=1)

    @property
    def loinc_code(self) -> str:
        """The single LOINC code in this concept (raises ValueError otherwise)."""
        codes = [c.code for c in self.coding if c.system == LOINC_SYSTEM]
        if len(codes) != 1:
            raise ValueError(
                f"expected exactly one coding with system {LOINC_SYSTEM}, found {len(codes)}"
            )
        return codes[0]


class Reference(_Strict):
    reference: str = Field(pattern=r"^Patient/[A-Za-z0-9\-.]{1,64}$")


class Quantity(_Strict):
    # allow_inf_nan=False: NaN compares False with everything, so it would
    # slip through naive "low <= value <= high" checks if we did not forbid it.
    value: float = Field(allow_inf_nan=False)
    unit: str = Field(min_length=1)  # human-readable, e.g. "beats/minute"
    system: Literal["http://unitsofmeasure.org"]
    code: str = Field(min_length=1)  # UCUM code, e.g. "/min"


class Component(_Strict):
    code: CodeableConcept
    valueQuantity: Quantity

    @property
    def loinc_code(self) -> str:
        return self.code.loinc_code


class Observation(_Strict):
    resourceType: Literal["Observation"]
    id: FhirId
    status: Literal["preliminary", "final", "amended", "corrected"]
    code: CodeableConcept
    subject: Reference
    effectiveDateTime: AwareDatetime
    valueQuantity: Quantity | None = None
    component: list[Component] | None = None

    @property
    def patient_id(self) -> str:
        return self.subject.reference.removeprefix("Patient/")

    @property
    def loinc_code(self) -> str:
        return self.code.loinc_code

    @model_validator(mode="after")
    def _validate_clinical_shape(self) -> Self:
        if self.effectiveDateTime > datetime.now(UTC) + MAX_CLOCK_SKEW:
            raise ValueError("effectiveDateTime is in the future")

        code = self.code.loinc_code
        if code == BP_PANEL:
            _check_blood_pressure(self)
        elif code in SIMPLE_VITAL_CODES:
            _check_simple_vital(self, code)
        else:
            supported = ", ".join(sorted(SIMPLE_VITAL_CODES | {BP_PANEL}))
            raise ValueError(f"unsupported LOINC code '{code}'; supported codes: {supported}")
        return self


def _check_quantity(q: Quantity, spec: VitalSpec, label: str) -> None:
    if q.code != spec.unit:
        raise ValueError(
            f"{label}: expected UCUM unit '{spec.unit}' for {spec.name}, got '{q.code}'"
        )
    if not spec.low <= q.value <= spec.high:
        raise ValueError(
            f"{label}: value {q.value} is outside the plausible range "
            f"{spec.low}-{spec.high} {spec.unit} for {spec.name}"
        )


def _check_simple_vital(obs: Observation, code: str) -> None:
    if obs.component:
        raise ValueError("this vital sign must use 'valueQuantity', not 'component'")
    if obs.valueQuantity is None:
        raise ValueError("'valueQuantity' is required for this vital sign")
    _check_quantity(obs.valueQuantity, VITAL_SPECS[code], "valueQuantity")


def _check_blood_pressure(obs: Observation) -> None:
    if obs.valueQuantity is not None:
        raise ValueError("blood pressure panel must use 'component', not 'valueQuantity'")
    components = obs.component or []
    codes = [c.loinc_code for c in components]
    if sorted(codes) != sorted([SYSTOLIC, DIASTOLIC]):
        raise ValueError(
            f"blood pressure panel needs exactly one systolic ({SYSTOLIC}) "
            f"and one diastolic ({DIASTOLIC}) component, got {codes}"
        )
    by_code = {c.loinc_code: c.valueQuantity for c in components}
    _check_quantity(by_code[SYSTOLIC], VITAL_SPECS[SYSTOLIC], "systolic")
    _check_quantity(by_code[DIASTOLIC], VITAL_SPECS[DIASTOLIC], "diastolic")
    if by_code[SYSTOLIC].value <= by_code[DIASTOLIC].value:
        raise ValueError("systolic pressure must be greater than diastolic pressure")
