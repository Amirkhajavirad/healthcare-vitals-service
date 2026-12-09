"""Ingestion: validated FHIR Observation -> rows in PostgreSQL.

Idempotency design
------------------
A naive "SELECT, then INSERT if missing" has a race: two requests with the same
id can both see "missing" and both insert. Instead we ask Postgres to decide
atomically with INSERT ... ON CONFLICT DO NOTHING.

We also store a hash of the content. If the same id arrives again with the SAME
content it is a harmless retry ("duplicate"). If it arrives with DIFFERENT
content, silently ignoring it would hide a data problem, so we raise a conflict
(HTTP 409).
"""

import hashlib
import json
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app import models
from app.fhir import schemas as fhir
from app.fhir.vitals import BP_PANEL, DIASTOLIC, SYSTOLIC
from app.services.alerts import evaluate_patients


class ContentConflictError(Exception):
    """Same observation id, different content."""

    def __init__(self, observation_id: str) -> None:
        super().__init__(
            f"Observation '{observation_id}' already exists with different content. "
            "Observation ids must be unique; use a new id for a new measurement."
        )
        self.observation_id = observation_id


@dataclass(frozen=True)
class IngestResult:
    id: str
    status: Literal["created", "duplicate"]


def canonical_hash(payload: dict[str, Any]) -> str:
    """sha256 of the JSON with sorted keys, so key order/whitespace do not matter."""
    text = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _normalized_columns(obs: fhir.Observation) -> dict[str, Any]:
    if obs.loinc_code == BP_PANEL:
        parts = {c.loinc_code: c.valueQuantity for c in obs.component or []}
        return {
            "value": None,
            "unit": parts[SYSTOLIC].code,
            "systolic": parts[SYSTOLIC].value,
            "diastolic": parts[DIASTOLIC].value,
        }
    quantity = obs.valueQuantity
    assert quantity is not None  # guaranteed by the Observation validator
    return {"value": quantity.value, "unit": quantity.code, "systolic": None, "diastolic": None}


def _ingest_one(session: Session, obs: fhir.Observation) -> IngestResult:
    # 1) Make sure the patient exists (synthetic data: auto-create on first sight).
    session.execute(
        pg_insert(models.Patient)
        .values(id=obs.patient_id)
        .on_conflict_do_nothing(index_elements=["id"])
    )

    # 2) Store the VALIDATED resource, so stored JSON == what we checked.
    payload = obs.model_dump(mode="json", exclude_none=True)
    content_hash = canonical_hash(payload)

    row = {
        "id": obs.id,
        "patient_id": obs.patient_id,
        "code": obs.loinc_code,
        "effective_at": obs.effectiveDateTime,
        "resource": payload,
        "content_hash": content_hash,
        **_normalized_columns(obs),
    }

    # 3) Atomic insert. RETURNING gives a row only if we really inserted.
    inserted_id = session.execute(
        pg_insert(models.Observation)
        .values(**row)
        .on_conflict_do_nothing(index_elements=["id"])
        .returning(models.Observation.id)
    ).scalar_one_or_none()
    if inserted_id is not None:
        return IngestResult(obs.id, "created")

    # 4) It already existed: retry (same hash) or conflict (different hash)?
    existing_hash = session.execute(
        select(models.Observation.content_hash).where(models.Observation.id == obs.id)
    ).scalar_one()
    if existing_hash != content_hash:
        raise ContentConflictError(obs.id)
    return IngestResult(obs.id, "duplicate")


def ingest_observations(
    session: Session, observations: Sequence[fhir.Observation]
) -> list[IngestResult]:
    """Ingest in order, then re-score affected patients (this may create alerts).

    Does NOT commit; the caller commits once, so observations AND alerts are
    saved together or not at all.
    """
    results = [_ingest_one(session, obs) for obs in observations]
    # Only patients that really received NEW data need re-scoring. Scoring is
    # recomputed from the database each time, so arrival order does not matter.
    changed = {
        obs.patient_id
        for obs, result in zip(observations, results, strict=True)
        if result.status == "created"
    }
    evaluate_patients(session, changed)
    return results
