"""Live infrastructure connectivity tests (PostgreSQL and Redis)."""

import os

import pytest
from app.core.database import SessionLocal
from app.core.redis import check_redis_connection
from sqlalchemy import text

pytestmark = pytest.mark.integration


def _integration_enabled() -> bool:
    return os.getenv("RUN_INTEGRATION_TESTS", "").lower() == "true"


@pytest.mark.skipif(
    not _integration_enabled(),
    reason="Set RUN_INTEGRATION_TESTS=true with PostgreSQL and Redis running to execute.",
)
def test_live_postgres_connectivity() -> None:
    """Verify live PostgreSQL connection using configured DATABASE_URL."""
    with SessionLocal() as session:
        value = session.execute(text("SELECT 1")).scalar_one()
        assert value == 1


@pytest.mark.skipif(
    not _integration_enabled(),
    reason="Set RUN_INTEGRATION_TESTS=true with PostgreSQL and Redis running to execute.",
)
def test_live_redis_connectivity() -> None:
    """Verify live Redis PING using configured REDIS_URL."""
    assert check_redis_connection() is True
