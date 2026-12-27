"""Provider-independent OTP service with throttling, keyed hashing, and atomic consumption."""

from dataclasses import dataclass
from datetime import timedelta
from typing import Protocol

from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppException, ServiceUnavailableException
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    generate_numeric_otp,
    hash_secret_token,
    normalize_email,
    normalize_mobile,
    verify_secret_token,
)
from app.models.session import OTPChallenge
from app.repositories.session_repo import OTPRepository
from app.repositories.user_repo import UserRepository
from app.services.audit_service import AuditService
from app.utils.datetime import utc_now


@dataclass(frozen=True)
class OTPDispatchResult:
    """Result of an OTP provider dispatch attempt."""

    delivered: bool
    provider: str
    detail: str | None = None


class OTPDeliveryProvider(Protocol):
    """Contract for SMS or WhatsApp OTP delivery."""

    provider_name: str

    def send_otp(self, identifier: str, otp_code: str, purpose: str) -> OTPDispatchResult: ...


class DisabledOTPProvider:
    """Fail-closed provider when no SMS/WhatsApp credentials are configured."""

    provider_name = "disabled"
    is_configured = False

    def send_otp(self, identifier: str, otp_code: str, purpose: str) -> OTPDispatchResult:
        raise ServiceUnavailableException(
            message="OTP delivery provider is not configured in this environment."
        )


class SMSOTPProvider:
    """SMS OTP delivery via the configured MSG91 or Twilio NotificationClient."""

    provider_name = "sms"

    def __init__(self, settings: Settings) -> None:
        from app.integrations.notifications import NotificationClient

        self.settings = settings
        self.client = NotificationClient(
            settings=settings,
            enabled=settings.OTP_PROVIDER == "sms",
        )
        self.is_configured = self.client.sms_configured

    def send_otp(self, identifier: str, otp_code: str, purpose: str) -> OTPDispatchResult:
        if not self.is_configured:
            raise ServiceUnavailableException(
                message="SMS OTP provider credentials are not configured."
            )
        app_name = self.settings.APP_NAME
        expire_mins = self.settings.OTP_EXPIRE_MINUTES
        label = purpose.replace("_", " ")
        message = (
            f"Your {app_name} verification code for {label} is {otp_code}. "
            f"Valid for {expire_mins} minutes. Do not share it."
        )
        result = self.client.send_sms_sync(phone=identifier, message=message)
        return OTPDispatchResult(
            delivered=result.get("status") == "sent",
            provider=result.get("provider", self.provider_name),
        )


class WhatsAppOTPProviderStub:
    """Boundary stub for Meta WhatsApp authentication template OTP delivery."""

    provider_name = "whatsapp"
    is_configured = False

    def send_otp(self, identifier: str, otp_code: str, purpose: str) -> OTPDispatchResult:
        raise ServiceUnavailableException(
            message="WhatsApp OTP template credentials are not configured."
        )


def resolve_otp_provider(settings: Settings) -> OTPDeliveryProvider:
    """Select the configured OTP provider."""
    if settings.OTP_PROVIDER == "sms":
        return SMSOTPProvider(settings)
    if settings.OTP_PROVIDER == "whatsapp":
        return WhatsAppOTPProviderStub()
    return DisabledOTPProvider()


class OTPService:
    """Handles OTP generation, throttling, delivery, and atomic single-use verification."""

    def __init__(
        self,
        db: Session,
        settings: Settings | None = None,
        provider: OTPDeliveryProvider | None = None,
    ) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.otp_repo = OTPRepository(db)
        self.user_repo = UserRepository(db)
        self.audit = AuditService(db)
        self.provider = provider or resolve_otp_provider(self.settings)

    def request_otp(
        self,
        *,
        identifier: str,
        purpose: str,
        channel: str | None = None,
        ip_address: str | None = None,
    ) -> dict[str, object]:
        normalized = (
            normalize_email(identifier)
            if "@" in identifier
            else (normalize_mobile(identifier) or identifier.strip().lower())
        ) or ""
        enforce_rate_limit(
            bucket="otp_req_id",
            key=normalized,
            max_requests=3,
            window_seconds=max(60, self.settings.OTP_RESEND_COOLDOWN_SECONDS),
            settings=self.settings,
        )
        if ip_address:
            enforce_rate_limit(
                bucket="otp_req_ip",
                key=ip_address,
                max_requests=10,
                window_seconds=300,
                settings=self.settings,
            )

        # Fail closed before user lookup/challenge creation when OTP provider is unconfigured
        # (prevents 503 vs 200 account enumeration oracle).
        if not getattr(self.provider, "is_configured", True):
            raise ServiceUnavailableException(
                message="OTP delivery provider is not configured in this environment."
            )

        # Enforce resend cooldown against latest unconsumed challenge
        existing = self.otp_repo.get_latest_active(normalized, purpose)
        now = utc_now()
        if existing is not None:
            created = existing.created_at
            if created.tzinfo is None:
                from datetime import UTC

                created = created.replace(tzinfo=UTC)
            elapsed = (now - created).total_seconds()
            if elapsed < self.settings.OTP_RESEND_COOLDOWN_SECONDS:
                raise AppException(
                    message="Please wait before requesting another verification code.",
                    code="OTP_COOLDOWN",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    details={
                        "retry_after_seconds": int(
                            self.settings.OTP_RESEND_COOLDOWN_SECONDS - elapsed
                        )
                    },
                )

        user = self.user_repo.get_by_identifier(normalized)
        self.otp_repo.invalidate_previous(normalized, purpose)

        otp_code = generate_numeric_otp(6)
        otp_hash = hash_secret_token(f"{purpose}:{normalized}:{otp_code}", settings=self.settings)
        challenge = OTPChallenge(
            user_id=user.id if user else None,
            identifier=normalized,
            channel=channel or self.provider.provider_name,
            purpose=purpose,
            otp_hash=otp_hash,
            attempts=0,
            max_attempts=self.settings.OTP_MAX_ATTEMPTS,
            expires_at=now + timedelta(minutes=self.settings.OTP_EXPIRE_MINUTES),
            request_ip=ip_address,
        )
        self.otp_repo.create(challenge)

        # Only dispatch if user exists (or purpose is verification), but always return generic msg
        if user is not None:
            dispatch = self.provider.send_otp(normalized, otp_code, purpose)
            if not dispatch.delivered:
                raise ServiceUnavailableException(message="Failed to deliver verification code.")

        self.audit.log_action(
            actor_id=user.id if user else None,
            target_entity_type="otp_challenge",
            target_entity_id=challenge.id,
            action="otp.requested",
            ip_address=ip_address,
            details={"purpose": purpose, "channel": challenge.channel},
        )
        return {
            "message": "If the account is eligible, a verification code has been sent.",
            "expires_in_seconds": self.settings.OTP_EXPIRE_MINUTES * 60,
        }

    def verify_otp(
        self,
        *,
        identifier: str,
        otp_code: str,
        purpose: str,
        ip_address: str | None = None,
    ) -> OTPChallenge:
        normalized = (
            normalize_email(identifier)
            if "@" in identifier
            else (normalize_mobile(identifier) or identifier.strip().lower())
        ) or ""
        enforce_rate_limit(
            bucket="otp_verify",
            key=f"{normalized}:{ip_address or 'unknown'}",
            max_requests=10,
            window_seconds=300,
            settings=self.settings,
        )

        challenge = self.otp_repo.get_latest_active(normalized, purpose)
        now = utc_now()
        if challenge is None:
            raise AppException(
                message="Invalid or expired verification code.",
                code="INVALID_OTP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        expires_at = challenge.expires_at
        if expires_at.tzinfo is None:
            from datetime import UTC

            expires_at = expires_at.replace(tzinfo=UTC)

        if expires_at <= now or challenge.attempts >= challenge.max_attempts:
            raise AppException(
                message="Invalid or expired verification code.",
                code="INVALID_OTP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        expected_input = f"{purpose}:{normalized}:{otp_code.strip()}"
        if not verify_secret_token(expected_input, challenge.otp_hash, settings=self.settings):
            from sqlalchemy import update

            self.db.execute(
                update(OTPChallenge)
                .where(OTPChallenge.id == challenge.id)
                .values(attempts=OTPChallenge.attempts + 1)
                .execution_options(synchronize_session=False)
            )
            self.db.refresh(challenge, attribute_names=["attempts"])
            self.audit.record_security_event(
                user_id=challenge.user_id,
                event_type="otp_verification_failed",
                severity="warning",
                ip_address=ip_address,
                metadata={"purpose": purpose, "attempts": challenge.attempts},
            )
            self.db.commit()
            raise AppException(
                message="Invalid or expired verification code.",
                code="INVALID_OTP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        consumed = self.otp_repo.consume_if_active(challenge.id, challenge.otp_hash)
        if not consumed:
            raise AppException(
                message="Verification code has already been used or expired.",
                code="INVALID_OTP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        self.audit.log_action(
            actor_id=challenge.user_id,
            target_entity_type="otp_challenge",
            target_entity_id=challenge.id,
            action="otp.verified",
            ip_address=ip_address,
            details={"purpose": purpose},
        )
        return challenge
