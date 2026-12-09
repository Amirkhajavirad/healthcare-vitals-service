"""Database engine and the per-request session."""

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.settings import settings

# pool_pre_ping: test a pooled connection before using it, so a restarted
# database does not cause one failed request.
engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    """FastAPI dependency: one session per request, always closed afterwards.

    Closing without commit() rolls back, so a request that fails halfway
    leaves nothing behind.
    """
    with SessionLocal() as session:
        yield session
