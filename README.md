# Healthcare Vitals Service

![CI](https://github.com/Amirkhajavirad/healthcare-vitals-service/actions/workflows/ci.yml/badge.svg)

> ## ⚠️ Read this first
> **Synthetic data only.** This project contains no real patient data and must never be used with any.
> **Not a medical device.** Nothing here is clinically validated or suitable for patient care. The alert
> is a simplified early-warning score *inspired by* the NEWS2 chart (see "Scoring" below for exactly what
> is and is not implemented).

A portfolio project: a FastAPI + PostgreSQL service that ingests synthetic vital-sign measurements shaped
like FHIR `Observation` resources, validates them strictly, stores them idempotently, computes a simple
deterioration score, raises alerts, and serves a React + TypeScript dashboard that shows each patient's
risk, score history and vital charts with the scoring bands drawn on them. A replay script can send the
synthetic data step by step through the public API while the dashboard polls for changes.

![Live replay on the dashboard: a pre-generated synthetic trajectory is released step by step and alerts open as patients cross the score thresholds](docs/screenshots/demo.gif)

## Try it in 2 minutes

Requires Docker Desktop. Once the images are built, these steps took 49 seconds on my laptop (start
8 s, seed 4 s, the 12 held-back steps 37 s); the first `--build` downloads base images and
dependencies and takes longer.

```bash
# 1. start PostgreSQL, the API and the dashboard (migrations run automatically)
docker compose up -d --build

# 2. load the demo data: 20 synthetic patients, all still Low (wipes the database)
docker compose exec api python -m app.seed --demo --patients 20 --seed 42 --hours 48 --reset
```

3. Open http://localhost:3000 and switch **Live updates** on in the top bar.

```bash
# 4. replay the rest of the synthetic trajectory, one 2-hour step every 3 seconds (Ctrl+C to stop)
docker compose exec api python -m app.simulate --patients 20 --seed 42 --hours 48 --interval 3
```

Within about 36 seconds (12 steps) several patients move to Medium and High and alerts open on screen.
The API docs are at http://localhost:8000/docs. See "Live demo" below for what is (and is not)
happening.

## Project status

| Part | Status |
|---|---|
| FHIR-style Observation validation, idempotent single and batch ingestion | ✅ built |
| PostgreSQL schema and Alembic migration | ✅ built |
| Scoring, alerts with acknowledge, query endpoints, seed generator | ✅ built |
| Score history endpoint; scoring-config endpoint | ✅ built |
| React + TypeScript dashboard: list, patient page, charts with score bands, dark/light theme | ✅ built |
| Live replay simulator and dashboard live mode (polling) with a demo seed | ✅ built |
| Tests: pytest (real PostgreSQL), Vitest, Playwright end-to-end with axe scans; GitHub Actions CI | ✅ built |
| Lighthouse script and ingest benchmark script (run on demand) | ✅ built |

Anything not marked ✅ does not exist yet.

## Features

**API and data**
- Accepts FHIR-style Observations for heart rate, respiratory rate, oxygen saturation, body temperature
  and blood pressure (systolic + diastolic components).
- Rejects malformed or implausible input with a `422` that says which field is wrong and why.
- Idempotent ingestion: re-sending the same observation is harmless; re-using an id with *different*
  content returns `409`. Batch ingestion (up to 500) is all-or-nothing.
- A transparent 0-3 points per vital score with a per-vital breakdown; flags vitals that are missing or
  too old to count.
- An alert when a patient's level is medium or high; never two open alerts for the same patient and
  level. Alerts can be acknowledged.
- Query endpoints for patients (sorted by risk), observations (filter by code and time range,
  paginated), scores, score history and alerts; the scoring configuration is readable through the API.
- A seed script that generates reproducible synthetic patients, some of whom deteriorate over time, and
  a replay script that sends the same data step by step through the HTTP API.

**Dashboard**
- Patient list: summary cards (patients per level, open alerts, newest data time), a stacked bar of the
  risk distribution, search by patient id, level filter chips and sortable columns. Risk is always shown
  as text and a symbol as well as colour.
- Patient page: a score ring with the level badge; a "Score over time" step chart with dashed
  Medium/High threshold lines and alert markers; a tile per vital (latest value, an up/down/flat arrow
  compared with the previous reading, and how much older the reading is than the patient's newest
  reading); the score breakdown; the alert history with an Acknowledge button.
- A chart per vital with markers at the times alerts were triggered. The value ranges that score points
  are shaded and labelled "+1", "+2", "+3" at the left edge (a band too thin on screen for a label is
  only shaded), and all of them are listed as text under the chart; the bands come from
  `GET /scoring/config`. For blood pressure the text says the bands apply to the systolic value only.
  If that request fails, the charts are drawn without bands and a short note says so.
- Every chart has a one-sentence text description and a "view data as a table" alternative.
- Live mode: polls the API every 5 seconds; changed rows are marked for a moment.
- Loading skeletons, empty and error states.
- Dark theme by default, a light theme and a toggle (the first visit follows the operating system; the
  choice is saved). The Inter font is self-hosted (`@fontsource/inter`), not loaded from a CDN.
- The patient page (with the chart library) is loaded only when a patient is opened (`React.lazy`).

## Screenshots

All screenshots show synthetic data only.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/01-patient-list-dark.png" width="100%" alt="Patient list in the dark theme: summary cards per risk level, open alerts and newest data time, a stacked risk distribution bar, search and level filter chips, and the patient table sorted by risk with text-and-symbol risk badges">
      <br><sub>Patient list (dark theme): summary cards, risk distribution, search, level filters and the table sorted by risk.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/04-patient-list-light.png" width="100%" alt="The same patient list in the light theme">
      <br><sub>The same patient list in the light theme.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/02-patient-detail-dark-small.png" width="100%" alt="Top of a patient page: a score ring with the level badge, a score-over-time step chart with dashed Medium and High threshold lines, alert markers and a tooltip on one point, and the latest-vitals tiles with trend arrows">
      <br><sub>Patient page, top: score ring, "Score over time" chart with threshold lines, alert markers and a tooltip, and the latest vitals. <a href="docs/screenshots/02-patient-detail-dark.png">Full page (long image)</a>.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/03-vital-chart-bands.png" width="100%" alt="Vital charts on a patient page: each chart has shaded score bands labelled +1, +2 and +3, alert markers, a text list of the bands and a link to view the data as a table; the blood pressure chart shows systolic and a dashed diastolic line">
      <br><sub>Vital charts with shaded score bands, alert markers, the bands listed as text and a "view data as a table" link.</sub>
    </td>
  </tr>
</table>

<p>
  <img src="docs/screenshots/05-mobile-width.png" width="320" alt="The patient list at mobile width: navigation, theme toggle, Live updates button and the synthetic-data notice stacked at the top, then the summary cards in two columns and the risk distribution">
  <br><sub>Mobile width: the layout stacks and the synthetic-data notice stays visible.</sub>
</p>

## Architecture

```mermaid
flowchart LR
    browser["Browser<br/>React dashboard"] -->|"static files, /api/v1"| nginx["nginx<br/>(web container)"]
    nginx -->|"/api/v1"| api["FastAPI routers<br/>(app/api/v1)"]
    curl["curl / any client"] -->|"FHIR-style JSON"| api
    sim["Replay script<br/>(app/simulate.py)"] -->|"POST /observations/batch"| api
    api --> val["Pydantic validation<br/>(app/fhir)"]
    val --> ing["Ingestion<br/>(services/ingest.py)<br/>INSERT ... ON CONFLICT"]
    seed["Seed script<br/>(app/seed.py)"] --> ing
    ing --> alerts["Alert rule<br/>(services/alerts.py)"]
    alerts --> risk["Reading queries<br/>(services/risk.py)"]
    api -->|"scores, history"| risk
    alerts --> scoring["Scoring, pure function<br/>(app/scoring.py)"]
    api -->|"scores, history"| scoring
    cfg["Bands and thresholds<br/>(app/config.py)"] --> scoring
    cfg -->|"GET /scoring/config"| api
    ing --> db[("PostgreSQL 16<br/>patients · observations · alerts")]
    alerts --> db
    risk --> db
    alembic["Alembic migrations"] --> db
```

The seed script runs inside the API container and calls the ingestion service directly; the replay
script uses the public HTTP API like any other client.

## Live demo

The commands are the ones in "Try it in 2 minutes". **What you are watching is pre-generated.** The
deterioration is the same trajectory the normal seed produces, released one 2-hour step at a time.
Nothing reacts, learns or predicts:
- `--demo` stores the trajectory without its last 24 hours (12 steps), which is where the drift of the
  mild and deteriorating patients happens. With `--seed 42` every patient is still Low when the demo
  starts (a test checks this). `--demo` needs `--hours` greater than 24 and refuses to run otherwise.
- The replay script first sends those 12 held-back steps (about 36 seconds at the default 3-second
  interval), so patients cross the Medium and High thresholds and the API opens alerts while you watch.
  After that it continues the timeline: every profile stays at its end state with new noise.
- A test checks that a demo seed followed by the replay of the 12 held-back steps leaves the database
  in the same state (patients, observations, alerts) as a normal seed.

Without `--demo` the replay works the same way, but the deterioration has already happened in the
seeded data, so few new alerts open.

How it works:
- **The replay script** (`backend/app/simulate.py`) rebuilds the timeline from `--seed` and `--hours`
  with the seed generator (`app/seed_data.py`) and sends the steps after the newest stored reading:
  after a demo seed, the held-back steps first. Every `--interval` seconds it sends one step for all
  patients to `POST /api/v1/observations/batch` (Python standard library `urllib`). The API validates,
  stores, scores and raises alerts as usual.
- It **resumes** after the newest stored reading, so stopping and starting again does not resend steps.
  Before sending, it checks that the stored data really is this `--seed`/`--hours` timeline and stops
  with a message if it is not.
- Options: `--api-url` (default `http://localhost:8000`), `--patients`, `--seed`, `--hours` (all three
  must match the seed run), `--interval` seconds (default 3), `--steps` (default: run until Ctrl+C).
- **Stopping it from outside:** killing the `docker compose exec ... app.simulate` command from another
  process (for example `timeout`, or a script that ends) stops only the client, not the replay inside
  the container, which keeps sending steps. In scripts, pass `--steps N` so it ends by itself. To stop
  a replay that is still running, restart the API container: `docker compose restart api` (the data
  is kept).
- **The dashboard polls.** With Live updates on, the patient list and the patient page re-request their
  data every 5 seconds (the next request only starts after the previous one finished, and polling pauses
  while the browser tab is hidden). The top bar says "Live" or "Paused".
- **Two different times are shown.** "Last fetched hh:mm:ss UTC" is when the dashboard last got an
  answer from the API (the real clock). Reading times ("Newest reading (data time)", the table, the
  charts) are *synthetic* data times and move 2 hours per replay step.

What it does **not** do:
- No WebSocket or server push: the browser asks again every 5 seconds.
- No real devices or real patients: the numbers are generated.
- No fast-forwarding of time: each step is 2 hours of *synthetic* time, sent every few seconds. The
  synthetic timeline therefore catches up with the real clock after a while (the seed ends on
  2026-12-01 12:00 UTC). The API rejects readings more than 5 minutes in the future, so the replay
  then stops with a message; run the seed again with `--reset` to replay.

### Try the API with curl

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

With seeded data (a normal seed, the full 48 hours):

```bash
# 20 reproducible synthetic patients, 48 hours of readings each. --reset wipes the database first.
docker compose exec api python -m app.seed --patients 20 --seed 42 --reset

curl.exe "http://localhost:8000/api/v1/patients"                       # sorted by risk, highest first
curl.exe "http://localhost:8000/api/v1/patients/syn-004/score"         # latest score with breakdown
curl.exe "http://localhost:8000/api/v1/patients/syn-004/score-history" # score after every reading time
curl.exe "http://localhost:8000/api/v1/patients/syn-004/observations?code=8867-4&limit=5"
curl.exe "http://localhost:8000/api/v1/scoring/config"                 # bands, thresholds, max total
curl.exe "http://localhost:8000/api/v1/alerts?status=open&severity=high"
curl.exe -X POST "http://localhost:8000/api/v1/alerts/1/acknowledge"
```

The same `--seed` always produces the same data. Patient `syn-004` is one of the patients generated to
deteriorate (profiles repeat in the order stable, stable, mild, deteriorating).

## API (all under `/api/v1`)

| Method and path | What it does |
|---|---|
| `POST /observations` | Ingest one Observation (201 created, 200 duplicate, 409 same id different content, 422 invalid) |
| `POST /observations/batch` | Ingest up to 500 Observations, all-or-nothing; returns `created`, `duplicates` and a status per item |
| `GET /patients` | Patients sorted by current risk; `limit`, `offset` |
| `GET /patients/{id}/observations` | FHIR Observations, newest first; filters `code`, `start`, `end` (inclusive); `limit`, `offset` |
| `GET /patients/{id}/score` | Latest score and per-vital breakdown |
| `GET /patients/{id}/score-history` | Score as of each distinct reading time, oldest first: `{time, total, level, complete}` per point, plus `thresholds` (`medium_min`, `high_min`), `max_total` and `total_points`; `limit` (default 500, max 1000, newest kept); 404 for an unknown patient |
| `GET /scoring/config` | Read-only scoring configuration from `app/config.py`: per scored vital `key`, `name`, LOINC `code`, `scored_component` (blood pressure panel: the systolic code, else null), `unit` and `bands` (`[lower, upper)` intervals with `points`; `null` = unbounded), plus `thresholds`, `max_total`, `max_reading_age_seconds` and `alert_levels` |
| `GET /alerts` | Filters `patient_id`, `severity` (medium/high), `status` (open/acknowledged); `limit`, `offset` |
| `POST /alerts/{id}/acknowledge` | Acknowledge an alert (safe to repeat) |
| `GET /health` | Liveness plus database check (503 if the database is down) |

Interactive OpenAPI docs: http://localhost:8000/docs.

## Scoring (simplified, NOT clinically validated)

Each vital maps to 0-3 points; the total gives the level. The bands live in one file,
`backend/app/config.py`, with comments, and the API serves them at `GET /scoring/config` (the dashboard
takes them from there). They follow the Royal College of Physicians NEWS2 chart (SpO2 "Scale 1");
bands are half-open intervals so non-integer values never fall into a gap. The tables below are for
reading; `config.py` is the source of truth.

| Vital | 3 | 2 | 1 | 0 | 1 | 2 | 3 |
|---|---|---|---|---|---|---|---|
| Respiratory rate (/min) | ≤8 | | 9-11 | 12-20 | | 21-24 | ≥25 |
| Oxygen saturation (%) | ≤91 | 92-93 | 94-95 | ≥96 | | | |
| Systolic BP (mmHg) | ≤90 | 91-100 | 101-110 | 111-219 | | | ≥220 |
| Heart rate (/min) | ≤40 | | 41-50 | 51-90 | 91-110 | 111-130 | ≥131 |
| Temperature (°C) | ≤35.0 | | 35.1-36.0 | 36.1-38.0 | 38.1-39.0 | ≥39.1 | |

| Total | Level |
|---|---|
| 0-4 | low |
| 5-6 | medium |
| 7 or more | high |

What is **not** implemented compared with NEWS2: level of consciousness, supplemental oxygen, SpO2
Scale 2, and the "single parameter scoring 3" rule. The maximum possible total here is 15.

Rules around the score:
- **Missing vitals:** only the vitals present are scored, and the response says `complete: false` and
  marks each missing vital. An incomplete score can **underestimate** risk.
- **Stale vitals:** a reading more than 6 hours older than the patient's newest reading is shown but not
  scored (status `stale`).
- **"Now" is the patient's newest reading**, not the wall clock, so results are reproducible. The
  response includes `as_of` so a UI can show how recent the data is.
- **Alerts:** after new data arrives for a patient, the score is recomputed from the database. If the
  level is medium or high and there is no open alert at that level, one is created. The database
  enforces "one open alert per patient and level" with a partial unique index.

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

## Benchmarks

Measured results are generated by scripts in this repository and written to `docs/benchmarks/`. They
are not copied into this README, because they depend on the machine and change from run to run; each
file records the date, the settings, the tool versions and the machine it ran on.

- **Ingest benchmark:** [`docs/benchmarks/ingest.md`](docs/benchmarks/ingest.md) (every request's
  latency in `ingest.json`). Re-run with the stack started:

  ```bash
  python backend/scripts/bench_ingest.py      # Python 3.12+, standard library only, no virtualenv
  ```

  It sends N synthetic observations (default 10 000, for 50 patients) to `POST /observations/batch` in
  batches (default 500) from one sequential client over one keep-alive connection, and reports
  observations per second and the p50/p95/max request latency. It then sends the same batches again
  and checks that every item is reported as a duplicate, times `GET /patients` and
  `GET /patients/bench-0001/score-history`, and checks that the benchmark data opened no alerts.
  Options: `-n`, `--patients`, `--batch-size`, `--reads`, `--note` (free text saved with the results,
  e.g. the kind of machine), `--api-url`.
  The benchmark patients are named `bench-0001` … so they never mix with the demo patients (`syn-…`),
  and the script deletes them at the end (through `docker compose exec db psql`). `--keep` leaves them
  in place; `--cleanup-only` only deletes them. It refuses to start if `bench-0001` already exists.
  One sequential client measures that client's experience, not the server's maximum throughput.
- **Lighthouse:** [`docs/benchmarks/lighthouse.md`](docs/benchmarks/lighthouse.md) (every run in
  `lighthouse.json`). Re-run with `cd web && npm run lighthouse` (see "Lighthouse" below).

## Development

### Backend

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

### Dashboard

Requires Node.js (LTS).

```bash
cd web
npm install          # first time only
npm run dev          # http://localhost:5173, forwards /api to the backend on :8000
npm test             # Vitest component and API-client tests
npm run lint         # eslint
npm run typecheck    # tsc (app and e2e tests)
npm run build
```

The API must be running (`docker compose up -d db api`) for `npm run dev` to show data.

### End-to-end tests and accessibility scans (Playwright + axe)

The tests in `web/e2e/` drive a real browser (Chromium) against the full docker compose stack.

> **They wipe the stack's database.** Before the tests run, `web/e2e/global-setup.ts` waits for the
> stack, then runs the demo seed (`--reset`) and replays its 12 held-back steps, so every run starts
> from the same synthetic data with open Medium and High alerts. Run the demo commands again afterwards
> if you want a fresh demo.

```bash
docker compose up -d --build              # repo root
cd web
npx playwright install chromium           # first time only
npm run test:e2e                          # report: npx playwright show-report
```

What they cover (`web/e2e/dashboard.spec.ts`): the patient list loads and shows the synthetic-data
notice; search and the level filter; a patient page shows the score ring, the vital tiles, the
score-over-time chart and the vital charts with their score bands; the theme choice survives a reload;
with **Live updates** on, the "Last fetched" time changes; acknowledging an alert is saved.

`web/e2e/a11y.spec.ts` runs [axe](https://github.com/dequelabs/axe-core) (WCAG 2.0 and 2.1, levels A
and AA) on the patient list and a patient page, in the dark and the light theme (4 scans), and fails on
any violation. No rules are switched off. axe reports some items as "needs review" instead of pass or
fail, mostly text inside the SVG charts and decorative symbols, whose background it cannot work out;
those colours are covered by the contrast unit test instead. **Automated checks find only part of the
accessibility problems a page can have**: they do not replace testing with a keyboard and a screen
reader, which has not been done.

### Lighthouse (on demand)

```bash
docker compose up -d --build              # repo root
cd web
npm run lighthouse                        # also wipes and reseeds the database, like the e2e tests
```

`web/scripts/lighthouse.mjs` audits the patient list and one patient page with Lighthouse's mobile and
desktop settings, 3 runs each (`LH_RUNS=5 npm run lighthouse` for more), and writes
[`docs/benchmarks/lighthouse.md`](docs/benchmarks/lighthouse.md) (medians, date, tool versions, machine)
and `docs/benchmarks/lighthouse.json` (every run). It is not part of CI because the scores are noisy.

### CI

GitHub Actions (`.github/workflows/ci.yml`) runs four jobs:
- **backend:** ruff, ruff format check, mypy, and pytest with coverage against a PostgreSQL service
  container.
- **frontend:** eslint, tsc, Vitest and the production build.
- **docker-build:** builds both images.
- **e2e:** starts the compose stack, runs the Playwright tests and axe scans, and uploads the
  Playwright report, the test results and the container logs when they fail.

## Design decisions and trade-offs

**Data and API**
- **Strict FHIR subset (`extra="forbid"`).** Unknown fields are rejected, so what is validated is exactly
  what is stored. Trade-off: real-world FHIR resources with extra fields would need this relaxed.
- **One table of vital specs** (`app/fhir/vitals.py`) drives codes, units and ranges.
- **Idempotency in the database.** `INSERT ... ON CONFLICT DO NOTHING` avoids the select-then-insert race.
  A content hash distinguishes a harmless retry (same content → `200 duplicate`) from a real problem
  (same id, different content → `409`).
- **Normalized columns + raw JSONB.** Normalized columns for fast filtering; the validated JSON is kept
  alongside. A `CHECK` constraint guarantees "single value XOR both BP components".
- **Rules enforced by Postgres, not only by Python:** foreign keys, check constraints, and a partial
  unique index that allows at most one *open* alert per patient and level.
- **Atomic batches.** One transaction per request; any failure rolls back the whole batch.
- **Rows inserted one by one inside a transaction** (simple and readable) rather than one multi-row
  statement; batch size is capped at 500.

**Scoring**
- **Scoring is a pure function** (no database, no clock), so every rule is unit-tested with plain numbers,
  including boundaries, missing and stale vitals, and a worsening-trend scenario.
- **One source for every scoring number.** Bands, thresholds and the maximum age live in
  `backend/app/config.py`. The API serves them (`GET /scoring/config`, and `thresholds`/`max_total` in
  the score history), so the frontend has no copy: its tests use made-up bands to show nothing is
  hard-coded. If the history request fails, the score ring shows the number without a fill.
- **One query for "latest value of every vital for every patient"** using PostgreSQL `DISTINCT ON`,
  instead of one query per patient.
- **Score history replays the real scoring function.** The patient's readings are loaded with one query,
  oldest first; one pass keeps the latest reading per vital and calls `score_vitals` at each distinct
  reading time, so stale and missing rules are identical to `/score` (a test checks that the last point
  equals `/score`). Only the newest `limit` points are scored and returned. Trade-off: all of a patient's
  readings are read into memory for each request, which is fine for this synthetic data volume.
- **Score recomputed from the database on every change** instead of updated incrementally, so the result
  does not depend on the order in which observations arrive. Trade-off: more work per ingest.
- **Alert `triggered_at` (data time) is separate from `created_at` (system time)**, which matters for
  backdated synthetic data.
- **Seed data**: each patient has its own random generator derived from the seed, so one patient's data
  does not change when you ask for more patients.

**Dashboard**
- **One origin.** In development Vite proxies `/api`; in Docker nginx does. No CORS configuration is
  needed. nginx also gzips text responses and lets browsers cache the hashed files in `/assets/` for a
  year, while `index.html` is always revalidated.
- **Accessibility choices:** risk is always shown as text and a symbol as well as colour; a skip link,
  visible keyboard focus, table captions and header scopes, `aria-sort` on sortable columns, pressed state
  on filter chips; every chart has a text description and a data table (alert markers and score bands
  are listed as text too); the second blood-pressure line is dashed so the two lines differ by pattern,
  not only by colour; trend arrows and the score ring have text alternatives; animations and transitions
  are switched off under `prefers-reduced-motion`.
- **Colour contrast is tested.** All colours are CSS variables in `web/src/styles.css`, one block per
  theme. A Vitest test (`web/src/test/contrast.test.ts`) checks every text/background pair the UI uses
  for at least 4.5:1 (including labels on the strongest score-band tint), and non-text marks (bars,
  ring, chart lines, focus outline) for at least 3:1, in both themes.
- **Times are shown in UTC** so the screen always matches the data.
- **Stale responses are ignored.** The data hook aborts the previous request when the component goes away
  or the patient changes, so a slow old response cannot overwrite a newer one.
- **A typed API client** with one `ApiError` type: server messages (404, 409, 422) are shown to the user,
  and an unreachable server is reported as a clear message instead of a crash.

## Known limitations

- No authentication or authorization.
- Migrations run on container start; a real deployment would run them as a separate step.
- Only one UCUM unit per vital is accepted (no unit conversion, e.g. °F).
- Numeric values are stored with 3 decimal places in the normalized columns (the stored JSON keeps the
  original number).
- Patients are created automatically on first observation (acceptable for synthetic data only).
- Alerts are per level: a patient going from medium to high gets a second (high) alert, and the medium
  one stays open until acknowledged.
- Acknowledging does not silence a patient: the next new reading that is still medium or high opens a
  new alert (possible alert fatigue; a suppression window would address it). In the live replay this
  means an acknowledged alert reopens at the next step while the patient is still at that level.
- `GET /patients` scores every patient before paging (needed to sort by risk). Fine for hundreds of
  patients, not for millions.
- A patient nobody has measured for days is still scored from their last readings; use `as_of` to see
  how old the data is.
- Plausible-range validation rejects sensor or entry errors; it is not a clinical judgement.
- The dashboard loads the 500 newest observations of a patient in one request. It refreshes only in
  live mode, by polling every 5 seconds; each part of the patient page polls on its own timer, so the
  parts can be a few seconds apart.
- The patient list loads up to 500 patients; search, filters and sorting work on those in the browser.
- A vital tile's age is measured against the patient's newest reading (the same "now" the scoring uses),
  not against the wall clock.
- The replay script rebuilds the timeline from `--seed` and `--hours`. Before sending anything it checks
  that the newest stored reading of the first patient is exactly what those arguments generate, and
  refuses to start otherwise. Only that one patient is checked.
- On the blood-pressure chart the score-band shading spans the whole chart, behind the diastolic line
  too, although only systolic is scored (the text under the chart says so).
- A replay started with `docker compose exec` keeps running in the container if only the `exec`
  command is killed from outside (seen with `-T`, with SIGTERM and SIGINT); stop it with
  `docker compose restart api`, or use `--steps` in scripts.
- The e2e tests and the Lighthouse script wipe the stack's database (as does any seed with `--reset`).
- Accessibility: automated axe scans (4 page/theme combinations) and the contrast test pass, but the
  pages have not been tested with a screen reader.
- The benchmark uses one sequential client on one machine; it says nothing about concurrent load.

## What I would do next

- Authentication and per-role access.
- Server-sent events instead of polling, so the dashboard updates only when new readings arrive.
- An alert suppression window and automatic closing of lower-level alerts when a higher one opens.
- Unit conversion (for example °F to °C) at ingestion.
- A concurrency test for ingestion and a load test with several parallel clients.
- Manual accessibility testing with a keyboard and a screen reader.
- Stretch: find out what makes the patient page's mobile Largest Contentful Paint slow in Lighthouse.
