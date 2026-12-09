# Healthcare Vitals Service

![CI](https://github.com/Amirkhajavirad/healthcare-vitals-service/actions/workflows/ci.yml/badge.svg)

> ## ⚠️ Read this first
> **Synthetic data only.** This project contains no real patient data and must never be used with any.
> **Not a medical device.** Nothing here is clinically validated or suitable for patient care. The alert
> (added in week 2) is a simplified early-warning score *inspired by* published scoring systems.

A portfolio backend that ingests synthetic vital-sign measurements shaped like FHIR `Observation`
resources, validates them strictly, and stores them in PostgreSQL.

## Project status

| Part | Status |
|---|---|
| FHIR-style Observation validation | ✅ built (week 1) |
| PostgreSQL schema + Alembic migration | ✅ built (week 1) |
| `POST /observations`, `POST /observations/batch`, `GET /health` | ✅ built (week 1) |
| Scoring, alerts, query endpoints, seed generator | ⏳ week 2 |
| React dashboard, screenshots, demo GIF | ⏳ week 3 |

Anything not marked ✅ does not exist yet.

## What works today

- Accepts FHIR-style Observations for heart rate, respiratory rate, oxygen saturation, body temperature
  and blood pressure (systolic + diastolic components).
- Rejects malformed or implausible input with a `422` that says which field is wrong and why.
- Idempotent ingestion: re-sending the same observation is harmless; re-using an id with *different*
  content returns `409`.
- Batch ingestion is all-or-nothing.
- Interactive API docs (OpenAPI) at `/docs`.

## Architecture (current)

```mermaid
flowchart LR
    client["Client / curl"] -->|"FHIR-style JSON"| api["FastAPI<br/>/api/v1"]
    api --> val["Pydantic validation<br/>(app/fhir)"]
    val --> ing["Ingestion service<br/>INSERT ... ON CONFLICT"]
    ing --> db[("PostgreSQL 16<br/>patients · observations · alerts")]
    alembic["Alembic migrations"] --> db
```

## Run it (one command)

Requires Docker Desktop.

```bash
docker compose up --build
```

- API: http://localhost:8000 — interactive docs: http://localhost:8000/docs
- Migrations are applied automatically on start.

### Try it with curl

On Windows PowerShell use `curl.exe` (plain `curl` is a different command there).

```bash
# a valid heart rate -> 201 {"id":"demo-hr-001","status":"created"}
curl.exe -X POST http://localhost:8000/api/v1/observations -H "Content-Type: application/json" -d "@examples/heart_rate.json"

# send it again -> 200 {"id":"demo-hr-001","status":"duplicate"}
curl.exe -X POST http://localhost:8000/api/v1/observations -H "Content-Type: application/json" -d "@examples/heart_rate.json"

# a blood pressure panel
curl.exe -X POST http://localhost:8000/api/v1/observations -H "Content-Type: application/json" -d "@examples/blood_pressure.json"

# an implausible heart rate (900) -> 422 with a clear message
curl.exe -X POST http://localhost:8000/api/v1/observations -H "Content-Type: application/json" -d "@examples/bad_heart_rate.json"

curl.exe http://localhost:8000/api/v1/health
```

## Supported observations

| Vital | LOINC | UCUM unit | Plausible range accepted* |
|---|---|---|---|
| Heart rate | 8867-4 | `/min` | 20–250 |
| Respiratory rate | 9279-1 | `/min` | 4–60 |
| Oxygen saturation | 59408-5 | `%` | 50–100 |
| Body temperature | 8310-5 | `Cel` | 30–45 |
| Blood pressure panel | 85354-9 | `mm[Hg]` | systolic 8480-6: 40–300, diastolic 8462-4: 20–200, systolic > diastolic |

\*Plausible ranges only reject data-entry/sensor errors. They are **not** clinical normal ranges.
They are defined once, in `backend/app/fhir/vitals.py`.

## Development

```bash
# 1. start only the database
docker compose up -d db
# 2. create the test database (once)
docker compose exec db createdb -U vitals vitals_test

cd backend
python -m venv .venv
.venv\Scripts\activate              # Windows (Linux/macOS: source .venv/bin/activate)
pip install -r requirements-dev.txt

# PowerShell:  $env:DATABASE_URL="postgresql+psycopg://vitals:vitals@localhost:5432/vitals_test"
# bash:        export DATABASE_URL=postgresql+psycopg://vitals:vitals@localhost:5432/vitals_test
pytest --cov --cov-report=term-missing

ruff check .
ruff format --check .
mypy app
```

API tests run against a **real PostgreSQL**, and the schema is built with the real Alembic migration.
The test suite refuses to run unless the database name ends in `_test` (it truncates tables).

CI (GitHub Actions) runs: ruff, ruff format check, mypy, pytest with coverage against a Postgres
service container, and a Docker image build.

## Design decisions and trade-offs

- **Strict FHIR subset (`extra="forbid"`).** Unknown fields are rejected, so what is validated is exactly
  what is stored. Trade-off: real-world FHIR resources with extra fields would need this relaxed.
- **One table of vital specs** (`app/fhir/vitals.py`) drives codes, units and ranges.
- **Idempotency in the database.** `INSERT ... ON CONFLICT DO NOTHING` avoids the select-then-insert race.
  A content hash distinguishes a harmless retry (same content → `200 duplicate`) from a real problem
  (same id, different content → `409`).
- **Normalized columns + raw JSONB.** Normalized columns for fast filtering; the validated JSON is kept
  alongside. A `CHECK` constraint guarantees "single value XOR both BP components".
- **Rules enforced by Postgres, not only by Python:** foreign keys, check constraints, and a partial
  unique index that allows at most one *open* alert per patient and level (used from week 2).
- **Atomic batches.** One transaction per request; any failure rolls back the whole batch.
- **Rows inserted one by one inside a transaction** (simple and readable) rather than one multi-row
  statement; batch size is capped at 500.

## Known limitations

- No authentication or authorization.
- Migrations run on container start; a real deployment would run them as a separate step.
- Only one UCUM unit per vital is accepted (no unit conversion, e.g. °F).
- Numeric values are stored with 3 decimal places in the normalized columns (the stored JSON keeps the
  original number).
- Patients are created automatically on first observation (acceptable for synthetic data only).
