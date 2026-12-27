"""Transactional Email (SMTP) and SMS (MSG91 / Twilio) notification integration."""

from __future__ import annotations

import asyncio
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr
from typing import Protocol
from urllib.parse import quote

import httpx

from app.core.config import Settings, get_settings
from app.core.exceptions import ServiceUnavailableException
from app.core.logging import get_logger
from app.integrations.base import BaseIntegrationClient

logger = get_logger(__name__)


class NotificationProvider(Protocol):
    """Contract for transactional SMS and email notifications."""

    async def send_sms(self, phone: str, message: str) -> dict[str, str]: ...
    async def send_email(
        self, to_email: str, subject: str, body: str, html_body: str | None = None
    ) -> dict[str, str]: ...


def _mask_recipient(recipient: str) -> str:
    """Return a minimally identifying recipient hint safe for logs."""
    if "@" in recipient:
        local, _, domain = recipient.partition("@")
        prefix = local[:2] if len(local) >= 2 else "*"
        return f"{prefix}***@{domain}"
    digits = "".join(ch for ch in recipient if ch.isdigit())
    return f"***{digits[-4:]}" if len(digits) >= 4 else "***"


class NotificationClient(BaseIntegrationClient):
    """Real SMTP email and MSG91/Twilio SMS client with fail-closed boundaries."""

    integration_name = "notifications"

    def __init__(self, settings: Settings | None = None, enabled: bool | None = None) -> None:
        self.settings = settings or get_settings()
        is_enabled = self.settings.NOTIFICATIONS_ENABLED if enabled is None else enabled
        super().__init__(enabled=is_enabled)

    @property
    def email_configured(self) -> bool:
        """Return True when SMTP email settings are complete."""
        return bool(
            self.settings.SMTP_ENABLED
            and self.settings.SMTP_HOST.strip()
            and self.settings.SMTP_FROM_EMAIL.strip()
        )

    @property
    def sms_configured(self) -> bool:
        """Return True when an SMS provider is configured with credentials."""
        provider = self.settings.SMS_PROVIDER
        if provider == "msg91":
            return bool(self.settings.SMS_API_KEY.strip())
        if provider == "twilio":
            return bool(
                self.settings.TWILIO_ACCOUNT_SID.strip()
                and self.settings.TWILIO_AUTH_TOKEN.strip()
                and self.settings.TWILIO_FROM_NUMBER.strip()
            )
        return False

    def send_email_sync(
        self,
        to_email: str,
        subject: str,
        body: str,
        html_body: str | None = None,
    ) -> dict[str, str]:
        """Send a transactional email synchronously over SMTP."""
        self.ensure_enabled()
        if not self.email_configured:
            raise ServiceUnavailableException(
                message="SMTP email delivery is not configured in this environment."
            )

        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = formataddr((self.settings.SMTP_FROM_NAME, self.settings.SMTP_FROM_EMAIL))
        msg["To"] = to_email
        msg.set_content(body)
        if html_body:
            msg.add_alternative(html_body, subtype="html")

        host = self.settings.SMTP_HOST.strip()
        port = self.settings.SMTP_PORT
        timeout = self.settings.SMTP_TIMEOUT_SECONDS
        tls_context = ssl.create_default_context()

        try:
            if self.settings.SMTP_USE_SSL:
                with smtplib.SMTP_SSL(host, port, timeout=timeout, context=tls_context) as smtp:
                    if self.settings.SMTP_USERNAME and self.settings.SMTP_PASSWORD:
                        smtp.login(self.settings.SMTP_USERNAME, self.settings.SMTP_PASSWORD)
                    smtp.send_message(msg)
            else:
                with smtplib.SMTP(host, port, timeout=timeout) as smtp:
                    smtp.ehlo()
                    if self.settings.SMTP_USE_TLS:
                        smtp.starttls(context=tls_context)
                        smtp.ehlo()
                    if self.settings.SMTP_USERNAME and self.settings.SMTP_PASSWORD:
                        smtp.login(self.settings.SMTP_USERNAME, self.settings.SMTP_PASSWORD)
                    smtp.send_message(msg)
        except (OSError, smtplib.SMTPException) as exc:
            logger.warning(
                "smtp_email_failed",
                recipient=_mask_recipient(to_email),
                error_type=type(exc).__name__,
            )
            raise ServiceUnavailableException(
                message="Unable to send email notification right now."
            ) from exc

        logger.info("smtp_email_sent", recipient=_mask_recipient(to_email))
        return {"status": "sent", "channel": "email", "provider": "smtp"}

    def send_sms_sync(self, phone: str, message: str) -> dict[str, str]:
        """Send a transactional SMS synchronously via MSG91 or Twilio."""
        self.ensure_enabled()
        if not self.sms_configured:
            raise ServiceUnavailableException(
                message="SMS delivery provider is not configured in this environment."
            )

        provider = self.settings.SMS_PROVIDER
        timeout = self.settings.SMS_TIMEOUT_SECONDS

        try:
            with httpx.Client(timeout=timeout) as client:
                if provider == "msg91":
                    mobile_digits = "".join(ch for ch in phone if ch.isdigit())
                    payload: dict[str, object] = {
                        "sender": self.settings.SMS_SENDER_ID or "ASLFML",
                        "route": "4",
                        "country": "91",
                        "sms": [{"message": message, "to": [mobile_digits]}],
                    }
                    if self.settings.SMS_DLT_TEMPLATE_ID:
                        payload["DLT_TE_ID"] = self.settings.SMS_DLT_TEMPLATE_ID
                    resp = client.post(
                        "https://api.msg91.com/api/v2/sendsms",
                        headers={
                            "authkey": self.settings.SMS_API_KEY,
                            "Content-Type": "application/json",
                        },
                        json=payload,
                    )
                elif provider == "twilio":
                    sid = self.settings.TWILIO_ACCOUNT_SID.strip()
                    resp = client.post(
                        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                        auth=(sid, self.settings.TWILIO_AUTH_TOKEN),
                        data={
                            "From": self.settings.TWILIO_FROM_NUMBER,
                            "To": phone,
                            "Body": message,
                        },
                    )
                else:
                    raise ServiceUnavailableException(
                        message="SMS delivery provider is not configured in this environment."
                    )

            if resp.status_code >= 400:
                logger.warning(
                    "sms_delivery_failed",
                    provider=provider,
                    recipient=_mask_recipient(phone),
                    status_code=resp.status_code,
                )
                raise ServiceUnavailableException(
                    message="Unable to send SMS notification right now."
                )
        except httpx.HTTPError as exc:
            logger.warning(
                "sms_delivery_network_error",
                provider=provider,
                recipient=_mask_recipient(phone),
                error_type=type(exc).__name__,
            )
            raise ServiceUnavailableException(
                message="Unable to send SMS notification right now."
            ) from exc

        logger.info("sms_sent", provider=provider, recipient=_mask_recipient(phone))
        return {"status": "sent", "channel": "sms", "provider": provider}

    async def send_email(
        self,
        to_email: str,
        subject: str,
        body: str,
        html_body: str | None = None,
    ) -> dict[str, str]:
        """Async wrapper around SMTP email delivery."""
        return await asyncio.to_thread(self.send_email_sync, to_email, subject, body, html_body)

    async def send_sms(self, phone: str, message: str) -> dict[str, str]:
        """Async wrapper around SMS delivery."""
        return await asyncio.to_thread(self.send_sms_sync, phone, message)

    def send_password_reset_notification(
        self,
        *,
        full_name: str,
        email: str | None,
        mobile_number: str | None,
        raw_token: str,
    ) -> dict[str, str] | None:
        """Dispatch a password reset link via email (preferred) or SMS when enabled."""
        if not self.enabled:
            return None
        base_url = self.settings.PUBLIC_APP_URL.rstrip("/")
        reset_url = f"{base_url}/reset-password?token={quote(raw_token, safe='')}"
        expire_mins = self.settings.PASSWORD_RESET_EXPIRE_MINUTES
        app_name = self.settings.APP_NAME

        if email and self.email_configured:
            body = (
                f"Hello {full_name},\n\n"
                f"We received a request to reset your {app_name} password.\n"
                f"Reset your password using the link below (valid for {expire_mins} minutes):\n\n"
                f"{reset_url}\n\n"
                "If you did not request this, you can safely ignore this email."
            )
            return self.send_email_sync(
                to_email=email,
                subject=f"{app_name} — Password Reset Request",
                body=body,
            )

        if mobile_number and self.sms_configured:
            sms_body = (
                f"{app_name}: Reset your password (valid {expire_mins} min): {reset_url}"
            )
            return self.send_sms_sync(phone=mobile_number, message=sms_body)

        logger.warning(
            "password_reset_notification_skipped_no_channel",
            has_email=bool(email),
            has_mobile=bool(mobile_number),
        )
        return None

    def send_invitation_notification(
        self,
        *,
        full_name: str,
        email: str | None,
        mobile_number: str | None,
        raw_token: str,
    ) -> dict[str, str] | None:
        """Dispatch an account invitation link via email (preferred) or SMS when enabled."""
        if not self.enabled:
            return None
        base_url = self.settings.PUBLIC_APP_URL.rstrip("/")
        invite_url = f"{base_url}/invitations/accept?token={quote(raw_token, safe='')}"
        expire_hours = self.settings.INVITATION_EXPIRE_HOURS
        app_name = self.settings.APP_NAME

        if email and self.email_configured:
            body = (
                f"Hello {full_name},\n\n"
                f"You have been invited to join {app_name}.\n"
                f"Accept your invitation and set your password "
                f"(valid for {expire_hours} hours):\n\n"
                f"{invite_url}\n\n"
                "If you were not expecting this invitation, please ignore this email."
            )
            return self.send_email_sync(
                to_email=email,
                subject=f"You're invited to {app_name}",
                body=body,
            )

        if mobile_number and self.sms_configured:
            sms_body = (
                f"{app_name}: You are invited. Activate account "
                f"(valid {expire_hours}h): {invite_url}"
            )
            return self.send_sms_sync(phone=mobile_number, message=sms_body)

        logger.warning(
            "invitation_notification_skipped_no_channel",
            has_email=bool(email),
            has_mobile=bool(mobile_number),
        )
        return None
