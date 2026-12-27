"""Tests for real SMTP email and MSG91/Twilio SMS notification integration."""

from unittest.mock import MagicMock, patch

import pytest
from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableException
from app.integrations.base import IntegrationDisabledError
from app.integrations.notifications import NotificationClient
from app.services.otp_service import OTPService, resolve_otp_provider
from sqlalchemy.orm import Session


def test_notification_client_fails_closed_when_disabled() -> None:
    settings = Settings(APP_ENV="test", NOTIFICATIONS_ENABLED=False)
    client = NotificationClient(settings=settings)
    with pytest.raises(IntegrationDisabledError):
        client.send_email_sync("user@example.com", "Subject", "Body")
    with pytest.raises(IntegrationDisabledError):
        client.send_sms_sync("+919800000001", "Hello")


def test_smtp_email_dispatch_with_starttls() -> None:
    settings = Settings(
        APP_ENV="test",
        NOTIFICATIONS_ENABLED=True,
        SMTP_ENABLED=True,
        SMTP_HOST="smtp.example.com",
        SMTP_PORT=587,
        SMTP_USERNAME="apikey",
        SMTP_PASSWORD="secret-password",
        SMTP_FROM_EMAIL="noreply@aslfarmlink.local",
        SMTP_USE_TLS=True,
        SMTP_USE_SSL=False,
    )
    client = NotificationClient(settings=settings)
    smtp_instance = MagicMock()
    smtp_cm = MagicMock()
    smtp_cm.__enter__.return_value = smtp_instance
    smtp_cm.__exit__.return_value = False

    with patch("app.integrations.notifications.smtplib.SMTP", return_value=smtp_cm) as smtp_cls:
        res = client.send_email_sync("buyer@example.com", "Test Subject", "Plain text body")

    assert res == {"status": "sent", "channel": "email", "provider": "smtp"}
    smtp_cls.assert_called_once_with("smtp.example.com", 587, timeout=10)
    smtp_instance.starttls.assert_called_once()
    smtp_instance.login.assert_called_once_with("apikey", "secret-password")
    smtp_instance.send_message.assert_called_once()


def test_msg91_sms_dispatch_and_error_handling() -> None:
    settings = Settings(
        APP_ENV="test",
        NOTIFICATIONS_ENABLED=True,
        SMS_PROVIDER="msg91",
        SMS_API_KEY="msg91-key",
        SMS_SENDER_ID="ASLFML",
        SMS_DLT_TEMPLATE_ID="1207160000000",
    )
    client = NotificationClient(settings=settings)

    ok_resp = MagicMock(status_code=200)
    http_cm = MagicMock()
    http_cm.__enter__.return_value.post.return_value = ok_resp
    http_cm.__exit__.return_value = False

    with patch("app.integrations.notifications.httpx.Client", return_value=http_cm):
        res = client.send_sms_sync("+919800000002", "Your OTP is 123456")
    assert res == {"status": "sent", "channel": "sms", "provider": "msg91"}

    bad_resp = MagicMock(status_code=401)
    http_cm.__enter__.return_value.post.return_value = bad_resp
    with (
        patch("app.integrations.notifications.httpx.Client", return_value=http_cm),
        pytest.raises(ServiceUnavailableException),
    ):
        client.send_sms_sync("+919800000002", "Your OTP is 123456")


def test_twilio_sms_dispatch() -> None:
    settings = Settings(
        APP_ENV="test",
        NOTIFICATIONS_ENABLED=True,
        SMS_PROVIDER="twilio",
        TWILIO_ACCOUNT_SID="AC1234567890",
        TWILIO_AUTH_TOKEN="tok_secret",
        TWILIO_FROM_NUMBER="+15005550006",
    )
    client = NotificationClient(settings=settings)

    ok_resp = MagicMock(status_code=201)
    http_cm = MagicMock()
    http_cm.__enter__.return_value.post.return_value = ok_resp
    http_cm.__exit__.return_value = False

    with patch("app.integrations.notifications.httpx.Client", return_value=http_cm):
        res = client.send_sms_sync("+919800000003", "Hello from FarmLink")
    assert res == {"status": "sent", "channel": "sms", "provider": "twilio"}


def test_password_reset_notification_prefers_email_and_builds_link() -> None:
    settings = Settings(
        APP_ENV="test",
        PUBLIC_APP_URL="https://farmlink.example.com/",
        NOTIFICATIONS_ENABLED=True,
        SMTP_ENABLED=True,
        SMTP_HOST="smtp.example.com",
        SMTP_FROM_EMAIL="noreply@example.com",
    )
    client = NotificationClient(settings=settings)
    with patch.object(client, "send_email_sync", return_value={"status": "sent"}) as mock_email:
        res = client.send_password_reset_notification(
            full_name="Asha",
            email="asha@example.com",
            mobile_number="+919800000004",
            raw_token="abc+def/123",
        )
    assert res == {"status": "sent"}
    call_kwargs = mock_email.call_args.kwargs
    assert (
        "https://farmlink.example.com/reset-password?token=abc%2Bdef%2F123" in call_kwargs["body"]
    )


def test_sms_otp_provider_respects_configuration(db_session: Session) -> None:
    unconfigured = Settings(APP_ENV="test", OTP_PROVIDER="sms", SMS_PROVIDER="disabled")
    provider_off = resolve_otp_provider(unconfigured)
    assert provider_off.is_configured is False
    with pytest.raises(ServiceUnavailableException):
        OTPService(db_session, settings=unconfigured).request_otp(
            identifier="+919800000005", purpose="login"
        )

    configured = Settings(
        APP_ENV="test",
        OTP_PROVIDER="sms",
        SMS_PROVIDER="msg91",
        SMS_API_KEY="test-key",
    )
    provider_on = resolve_otp_provider(configured)
    assert provider_on.is_configured is True


def test_production_config_requires_credentials_when_notifications_enabled() -> None:
    with pytest.raises(ValueError, match="SMTP or SMS credentials"):
        Settings(
            APP_ENV="production",
            SECRET_KEY="a" * 40,
            MFA_ENCRYPTION_KEY="b" * 44,
            COOKIE_SECURE=True,
            NOTIFICATIONS_ENABLED=True,
            SMTP_ENABLED=False,
            SMS_PROVIDER="disabled",
        )
