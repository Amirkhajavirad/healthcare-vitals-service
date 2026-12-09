from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.v1 import api_router
from app.services.ingest import ContentConflictError

app = FastAPI(
    title="Healthcare Vitals Service",
    version="0.1.0",
    description=(
        "**SYNTHETIC DATA ONLY. NOT A MEDICAL DEVICE.** "
        "A portfolio project: ingests FHIR-style vital-sign Observations."
    ),
)
app.include_router(api_router, prefix="/api/v1")


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """A compact 422: where the problem is (`loc`) and what it is (`msg`).

    We deliberately do not echo the submitted input back in the response.
    """
    errors = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.exception_handler(ContentConflictError)
async def conflict_handler(request: Request, exc: ContentConflictError) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})
