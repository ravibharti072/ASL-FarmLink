"""Health and readiness endpoint schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class DependencyCheck(BaseModel):
    """Individual dependency connectivity check."""

    status: Literal["up", "down"]
    latency_ms: float | None = None
    detail: str | None = None


class HealthResponse(BaseModel):
    """Liveness probe response."""

    status: Literal["ok"]
    service: str
    version: str
    environment: str
    timestamp_utc: datetime
    business_timezone: str


class ReadinessResponse(BaseModel):
    """Readiness probe response including DB and Redis connectivity."""

    status: Literal["ready", "degraded"]
    service: str
    version: str
    environment: str
    timestamp_utc: datetime
    dependencies: dict[str, DependencyCheck]
