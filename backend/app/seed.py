"""Fill the database with SYNTHETIC patients.  Run from the backend folder:

    python -m app.seed --patients 20 --seed 42

Same arguments => same data. Use --reset to wipe all tables first.
Use --demo to store the trajectory WITHOUT its last 24 hours; the live replay
(python -m app.simulate) then sends those steps, so patients deteriorate and alerts
open while the dashboard is watched.
!!! SYNTHETIC DATA ONLY !!!
"""

import argparse
import sys
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import models
from app.db import SessionLocal, engine
from app.fhir import schemas as fhir
from app.seed_data import DEFAULT_END, DEMO_HOLD_BACK_HOURS, demo_series, generate_series
from app.services.ingest import ContentConflictError, ingest_observations


@dataclass(frozen=True)
class SeedSummary:
    patients: int
    observations_created: int
    observations_duplicate: int
    alerts: int


def seed_database(
    session: Session,
    n_patients: int,
    seed: int,
    hours: int = 48,
    end: datetime = DEFAULT_END,
    demo: bool = False,
) -> SeedSummary:
    """Ingest the generated series one time step at a time.

    Going step by step (and committing each) means alerts are created at the
    moment a patient's score crosses a threshold, so the alert history looks like
    real monitoring instead of one alert at the very end.
    """
    created = duplicate = 0
    series = (demo_series if demo else generate_series)(n_patients, seed, hours, end)
    for step in series:
        observations = [fhir.Observation.model_validate(raw) for raw in step]
        for result in ingest_observations(session, observations):
            if result.status == "created":
                created += 1
            else:
                duplicate += 1
        session.commit()

    patient_count = session.execute(select(func.count()).select_from(models.Patient)).scalar_one()
    alert_count = session.execute(select(func.count()).select_from(models.Alert)).scalar_one()
    return SeedSummary(patient_count, created, duplicate, alert_count)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed the database with synthetic patients.")
    parser.add_argument("--patients", type=int, default=20, help="number of patients (default 20)")
    parser.add_argument("--seed", type=int, default=42, help="random seed (default 42)")
    parser.add_argument("--hours", type=int, default=48, help="hours of history (default 48)")
    parser.add_argument("--reset", action="store_true", help="DELETE all data first")
    parser.add_argument(
        "--demo",
        action="store_true",
        help=f"leave out the last {DEMO_HOLD_BACK_HOURS} hours for the live replay "
        "(python -m app.simulate); needs --hours greater than 24",
    )
    args = parser.parse_args(argv)
    if args.demo and args.hours <= DEMO_HOLD_BACK_HOURS:
        # Checked before touching the database, so a bad command never wipes data.
        parser.error(
            f"--demo needs --hours greater than {DEMO_HOLD_BACK_HOURS} (got {args.hours}): "
            f"it holds back the last {DEMO_HOLD_BACK_HOURS} hours of the trajectory for the "
            "live replay."
        )

    with SessionLocal() as session:
        if args.reset:
            print(f"Wiping all tables in database '{engine.url.database}' ...")
            session.execute(
                text("TRUNCATE alerts, observations, patients RESTART IDENTITY CASCADE")
            )
            session.commit()
        try:
            summary = seed_database(session, args.patients, args.seed, args.hours, demo=args.demo)
        except ContentConflictError as error:
            session.rollback()
            print(
                f"Error: {error}\nThe database already holds different seed data; "
                "run again with --reset."
            )
            return 1

    print(
        f"Done. patients in database: {summary.patients}, "
        f"observations created: {summary.observations_created}, "
        f"already present: {summary.observations_duplicate}, "
        f"alerts in database: {summary.alerts}"
    )
    if args.demo:
        print(
            f"Demo seed: the last {DEMO_HOLD_BACK_HOURS} hours were held back. "
            "Start the replay with: python -m app.simulate "
            f"--patients {args.patients} --seed {args.seed} "
            f"--hours {args.hours}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
