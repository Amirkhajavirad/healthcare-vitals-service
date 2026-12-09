"""initial schema: patients, observations, alerts

Revision ID: 0001
Revises:
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "patients",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )

    op.create_table(
        "observations",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("patient_id", sa.String(64), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("code", sa.String(16), nullable=False),
        sa.Column("effective_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("value", sa.Numeric(8, 3), nullable=True),
        sa.Column("unit", sa.String(32), nullable=False),
        sa.Column("systolic", sa.Numeric(8, 3), nullable=True),
        sa.Column("diastolic", sa.Numeric(8, 3), nullable=True),
        sa.Column("resource", postgresql.JSONB(), nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "(value IS NOT NULL AND systolic IS NULL AND diastolic IS NULL) OR "
            "(value IS NULL AND systolic IS NOT NULL AND diastolic IS NOT NULL)",
            name="ck_observations_value_or_bp",
        ),
    )
    op.create_index(
        "ix_observations_patient_code_time",
        "observations",
        ["patient_id", "code", "effective_at"],
    )

    op.create_table(
        "alerts",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.String(64), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("level", sa.String(8), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(16), server_default=sa.text("'open'"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("level IN ('medium', 'high')", name="ck_alerts_level"),
        sa.CheckConstraint("status IN ('open', 'acknowledged')", name="ck_alerts_status"),
    )
    op.create_index(
        "uq_alerts_one_open_per_patient_level",
        "alerts",
        ["patient_id", "level"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
    )


def downgrade() -> None:
    op.drop_index("uq_alerts_one_open_per_patient_level", table_name="alerts")
    op.drop_table("alerts")
    op.drop_index("ix_observations_patient_code_time", table_name="observations")
    op.drop_table("observations")
    op.drop_table("patients")
