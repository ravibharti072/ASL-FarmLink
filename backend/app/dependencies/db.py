"""Database session FastAPI dependency."""

from collections.abc import Generator

from sqlalchemy.orm import Session

from app.core.database import get_db


def get_db_session() -> Generator[Session, None, None]:
    """Provide a transactional SQLAlchemy session to request handlers."""
    yield from get_db()
