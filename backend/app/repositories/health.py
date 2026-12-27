"""Repository for infrastructure health checks (database and Redis)."""

import time

from sqlalchemy.orm import Session

from app.core.database import check_database_connection
from app.core.redis import check_redis_connection


class HealthRepository:
    """Performs low-level connectivity checks for PostgreSQL and Redis."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def check_postgres(self) -> tuple[bool, float, str | None]:
        """Run SELECT 1 against PostgreSQL and measure latency."""
        start = time.perf_counter()
        try:
            ok = check_database_connection(self.db)
            elapsed = round((time.perf_counter() - start) * 1000, 2)
            return ok, elapsed, None if ok else "Unexpected query result"
        except Exception as exc:
            elapsed = round((time.perf_counter() - start) * 1000, 2)
            return False, elapsed, type(exc).__name__

    def check_redis(self) -> tuple[bool, float, str | None]:
        """Run PING against Redis and measure latency."""
        start = time.perf_counter()
        try:
            ok = check_redis_connection()
            elapsed = round((time.perf_counter() - start) * 1000, 2)
            return ok, elapsed, None if ok else "Redis ping failed"
        except Exception as exc:
            elapsed = round((time.perf_counter() - start) * 1000, 2)
            return False, elapsed, type(exc).__name__
