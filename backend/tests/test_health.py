"""Tests for /api/v1/health, /api/v1/ready, headers, and error envelopes."""

from app.core.config import Settings
from app.repositories.health import HealthRepository
from fastapi.testclient import TestClient


def test_liveness_health_endpoint(client: TestClient) -> None:
    """GET /api/v1/health returns 200 with service metadata and security headers."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "ASL FarmLink"
    assert body["business_timezone"] == "Asia/Kolkata"
    assert "timestamp_utc" in body

    assert response.headers["X-Request-ID"]
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"


def test_readiness_endpoint_all_up(
    client: TestClient, test_settings: Settings, monkeypatch: object
) -> None:
    """GET /api/v1/ready returns 200 when Postgres and Redis checks pass."""
    monkeypatch.setattr(test_settings, "REDIS_ENABLED", True)  # type: ignore[attr-defined]
    monkeypatch.setattr(  # type: ignore[attr-defined]
        HealthRepository, "check_postgres", lambda self: (True, 1.2, None)
    )
    monkeypatch.setattr(  # type: ignore[attr-defined]
        HealthRepository, "check_redis", lambda self: (True, 0.8, None)
    )

    response = client.get("/api/v1/ready")
    assert response.status_code == 200

    body = response.json()
    assert body["status"] == "ready"
    assert body["dependencies"]["postgres"]["status"] == "up"
    assert body["dependencies"]["redis"]["status"] == "up"


def test_readiness_endpoint_degraded(
    client: TestClient, test_settings: Settings, monkeypatch: object
) -> None:
    """GET /api/v1/ready returns 503 when any dependency is down."""
    monkeypatch.setattr(test_settings, "REDIS_ENABLED", True)  # type: ignore[attr-defined]
    monkeypatch.setattr(  # type: ignore[attr-defined]
        HealthRepository, "check_postgres", lambda self: (True, 1.0, None)
    )
    monkeypatch.setattr(  # type: ignore[attr-defined]
        HealthRepository, "check_redis", lambda self: (False, 2.0, "ConnectionError")
    )

    response = client.get("/api/v1/ready")
    assert response.status_code == 503

    body = response.json()
    assert body["status"] == "degraded"
    assert body["dependencies"]["postgres"]["status"] == "up"
    assert body["dependencies"]["redis"]["status"] == "down"


def test_not_found_uses_standard_error_envelope(client: TestClient) -> None:
    """Unknown routes return the standardized JSON error envelope."""
    response = client.get("/api/v1/non-existent-route")
    assert response.status_code == 404

    body = response.json()
    assert body["success"] is False
    assert body["error"]["code"] == "HTTP_404"
    assert body["request_id"]
