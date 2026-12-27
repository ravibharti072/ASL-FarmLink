"""Service layer for system liveness and readiness checks."""

from app.core.config import Settings
from app.repositories.health import HealthRepository
from app.schemas.health import DependencyCheck, HealthResponse, ReadinessResponse
from app.utils.datetime import utc_now


class HealthService:
    """Coordinates health and readiness verification."""

    def __init__(self, repository: HealthRepository, settings: Settings) -> None:
        self.repository = repository
        self.settings = settings

    def get_liveness(self) -> HealthResponse:
        """Return basic liveness status without external dependency calls."""
        return HealthResponse(
            status="ok",
            service=self.settings.APP_NAME,
            version=self.settings.APP_VERSION,
            environment=self.settings.APP_ENV,
            timestamp_utc=utc_now(),
            business_timezone=self.settings.BUSINESS_TIMEZONE,
        )

    def get_readiness(self) -> ReadinessResponse:
        """Check PostgreSQL connectivity (and Redis when enabled) and return readiness status."""
        pg_ok, pg_ms, pg_err = self.repository.check_postgres()
        dependencies = {
            "postgres": DependencyCheck(
                status="up" if pg_ok else "down",
                latency_ms=pg_ms,
                detail=pg_err,
            ),
        }
        overall_ok = pg_ok

        if self.settings.REDIS_ENABLED:
            redis_ok, redis_ms, redis_err = self.repository.check_redis()
            dependencies["redis"] = DependencyCheck(
                status="up" if redis_ok else "down",
                latency_ms=redis_ms,
                detail=redis_err,
            )
            overall_ok = overall_ok and redis_ok

        overall: str = "ready" if overall_ok else "degraded"
        return ReadinessResponse(
            status=overall,  # type: ignore[arg-type]
            service=self.settings.APP_NAME,
            version=self.settings.APP_VERSION,
            environment=self.settings.APP_ENV,
            timestamp_utc=utc_now(),
            dependencies=dependencies,
        )
