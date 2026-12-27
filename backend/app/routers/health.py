"""Health and readiness API endpoints."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.dependencies.db import get_db_session
from app.repositories.health import HealthRepository
from app.schemas.health import HealthResponse, ReadinessResponse
from app.services.health import HealthService

router = APIRouter(tags=["System Health"])


def get_health_service(
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> HealthService:
    """Construct HealthService with injected repository and settings."""
    return HealthService(repository=HealthRepository(db), settings=settings)


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Liveness check",
    description="Returns basic service liveness status without querying downstream dependencies.",
)
def health_check(
    service: HealthService = Depends(get_health_service),
) -> HealthResponse:
    """Liveness probe endpoint."""
    return service.get_liveness()


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    summary="Readiness check",
    description="Verifies PostgreSQL and Redis connectivity. Returns 503 if degraded.",
)
def readiness_check(
    response: Response,
    service: HealthService = Depends(get_health_service),
) -> ReadinessResponse:
    """Readiness probe endpoint."""
    result = service.get_readiness()
    if result.status != "ready":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return result
