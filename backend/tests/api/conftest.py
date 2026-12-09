"""Fixtures for API tests. These use a REAL PostgreSQL database (no DB mocks).

The database comes from the DATABASE_URL environment variable. Its name MUST end
with "_test": the tests TRUNCATE tables, and we never want that to touch dev data.
"""

from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.db import engine
from app.main import app

BACKEND_DIR = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="session", autouse=True)
def migrated_database() -> Iterator[None]:
    db_name = engine.url.database or ""
    if not db_name.endswith("_test"):
        pytest.exit(
            f"Refusing to run API tests on database '{db_name}': its name must end with "
            "'_test' because the tests wipe tables. Set DATABASE_URL to a *_test database.",
            returncode=2,
        )
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    # Build the schema with the REAL migrations, so the migrations are tested too
    # (and a downgrade/upgrade round trip is exercised on every run).
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
def clean_tables(migrated_database: None) -> None:
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE alerts, observations, patients RESTART IDENTITY CASCADE"))


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client
