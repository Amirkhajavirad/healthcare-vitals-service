from typing import Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field

from app.api.v1.deps import SessionDep
from app.fhir import schemas as fhir
from app.services.ingest import IngestResult, ingest_observations
from app.settings import settings

router = APIRouter(prefix="/observations", tags=["observations"])


class IngestResultOut(BaseModel):
    id: str
    status: Literal["created", "duplicate"]


class ObservationBatch(BaseModel):
    observations: list[fhir.Observation] = Field(min_length=1, max_length=settings.max_batch_size)


class BatchResultOut(BaseModel):
    created: int
    duplicates: int
    results: list[IngestResultOut]


def _out(result: IngestResult) -> IngestResultOut:
    return IngestResultOut(id=result.id, status=result.status)


@router.post(
    "",
    response_model=IngestResultOut,
    status_code=201,
    responses={
        200: {"description": "Same observation was already stored (idempotent retry)."},
        409: {"description": "Same id already stored with different content."},
    },
)
def create_observation(
    observation: fhir.Observation, session: SessionDep, response: Response
) -> IngestResultOut:
    """Ingest one FHIR-style Observation. Safe to retry."""
    result = ingest_observations(session, [observation])[0]
    session.commit()
    if result.status == "duplicate":
        response.status_code = 200
    return _out(result)


@router.post("/batch", response_model=BatchResultOut)
def create_observations_batch(batch: ObservationBatch, session: SessionDep) -> BatchResultOut:
    """Ingest many Observations atomically: if any item fails, none are stored."""
    results = ingest_observations(session, batch.observations)
    session.commit()
    return BatchResultOut(
        created=sum(r.status == "created" for r in results),
        duplicates=sum(r.status == "duplicate" for r in results),
        results=[_out(r) for r in results],
    )
