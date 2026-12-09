"""Database tables (SQLAlchemy 2.x typed ORM).

Three tables: patients, observations, alerts.
Rules that matter are enforced BY THE DATABASE (primary keys, foreign keys,
CHECK constraints, one partial unique index), not only by Python code.
"""

from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Patient(Base):
    __tablename__ = "patients"

    # Synthetic patient id, e.g. "p001". The part after "Patient/" in FHIR.
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Observation(Base):
    __tablename__ = "observations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # FHIR Observation.id
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"))

    # --- normalized columns (fast to filter, chart and score) ---
    code: Mapped[str] = mapped_column(String(16))  # LOINC of the observation
    effective_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    value: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))  # NULL for BP panel
    unit: Mapped[str] = mapped_column(String(32))  # UCUM code
    systolic: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))  # BP panel only
    diastolic: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))  # BP panel only

    # --- the validated resource as JSON, plus a fingerprint of it ---
    resource: Mapped[dict[str, Any]] = mapped_column(JSONB)
    content_hash: Mapped[str] = mapped_column(String(64))  # sha256 of canonical JSON

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        # Either a single value, or both BP components. Never a mix, never neither.
        CheckConstraint(
            "(value IS NOT NULL AND systolic IS NULL AND diastolic IS NULL) OR "
            "(value IS NULL AND systolic IS NOT NULL AND diastolic IS NOT NULL)",
            name="ck_observations_value_or_bp",
        ),
        # The main query shape: one patient, one vital, newest first.
        Index("ix_observations_patient_code_time", "patient_id", "code", "effective_at"),
    )


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"))
    level: Mapped[str] = mapped_column(String(8))  # "medium" | "high"
    score: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), server_default=text("'open'"))
    # created_at = when the SYSTEM made the alert; triggered_at = the DATA time
    # (newest reading) that caused it. They differ for backdated/synthetic data.
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    triggered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint("level IN ('medium', 'high')", name="ck_alerts_level"),
        CheckConstraint("status IN ('open', 'acknowledged')", name="ck_alerts_status"),
        # "No duplicate OPEN alert for the same patient and level" enforced by
        # Postgres itself. A partial unique index only covers rows where
        # status = 'open', so acknowledged alerts do not block new ones.
        Index(
            "uq_alerts_one_open_per_patient_level",
            "patient_id",
            "level",
            unique=True,
            postgresql_where=text("status = 'open'"),
        ),
    )
