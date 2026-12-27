"""Unit tests for core config, logging redaction, datetime, security, and integrations."""

import asyncio
from datetime import UTC, datetime

import pytest
from app.core.config import Settings
from app.core.database import check_database_connection
from app.core.logging import redact_sensitive_processor
from app.integrations.base import IntegrationDisabledError
from app.integrations.mandi import MandiDataClient
from app.integrations.whatsapp import MetaWhatsAppClient
from app.utils.datetime import to_business_timezone, utc_now
from app.workers.tasks import system_ping


def test_production_settings_rejects_default_secret() -> None:
    """Production environment must reject weak/default SECRET_KEY."""
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(
            APP_ENV="production",
            APP_DEBUG=False,
            SECRET_KEY="dev-only-change-me-in-production-use-64-char-random-string",
        )


def test_production_settings_rejects_debug_mode() -> None:
    """Production environment must reject APP_DEBUG=True."""
    with pytest.raises(ValueError, match="APP_DEBUG"):
        Settings(
            APP_ENV="production",
            APP_DEBUG=True,
            SECRET_KEY="a" * 64,
            MFA_ENCRYPTION_KEY="b" * 44,
        )


def test_logging_redacts_sensitive_fields() -> None:
    """Sensitive keys are recursively redacted from structured log events."""
    event = {
        "event": "user_login",
        "password": "my-secret-password",
        "nested": {"api_key": "sk-12345", "safe": "ok"},
    }
    redacted = redact_sensitive_processor(None, "info", event)
    assert redacted["password"] == "[REDACTED]"
    assert redacted["nested"]["api_key"] == "[REDACTED]"
    assert redacted["nested"]["safe"] == "ok"


def test_datetime_utc_and_ist_conversion() -> None:
    """UTC timestamps convert accurately to Asia/Kolkata (+05:30)."""
    now = utc_now()
    assert now.tzinfo is UTC

    utc_dt = datetime(2026, 1, 15, 12, 0, 0, tzinfo=UTC)
    ist_dt = to_business_timezone(utc_dt)
    assert ist_dt.hour == 17
    assert ist_dt.minute == 30


def test_database_check_with_sqlite_session(db_session) -> None:
    """check_database_connection executes SELECT 1 cleanly."""
    assert check_database_connection(db_session) is True


def test_integrations_fail_closed_when_disabled() -> None:
    """Disabled integration boundaries must raise IntegrationDisabledError."""
    wa = MetaWhatsAppClient(enabled=False)
    with pytest.raises(IntegrationDisabledError):
        asyncio.run(wa.send_template_message("+919999999999", "order_confirm", ["123"]))

    mandi = MandiDataClient(enabled=False)
    with pytest.raises(IntegrationDisabledError):
        asyncio.run(mandi.fetch_daily_prices("Tomato"))


def test_auth_stubs_fail_closed(client) -> None:
    """Protected auth endpoints fail closed with 401 when unauthenticated."""
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 401


def test_celery_system_ping_task() -> None:
    """Celery system_ping task executes synchronously in unit tests."""
    result = system_ping()
    assert result["status"] == "pong"
    assert "timestamp_utc" in result
