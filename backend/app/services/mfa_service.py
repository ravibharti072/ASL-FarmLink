"""TOTP-based Multi-Factor Authentication (MFA) service."""

import re
import secrets
from uuid import UUID

import pyotp
from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppException, ForbiddenException
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    decrypt_mfa_secret,
    encrypt_mfa_secret,
    hash_password,
    verify_password,
)
from app.models.identity import User
from app.repositories.session_repo import MFARepository
from app.services.audit_service import AuditService
from app.utils.datetime import utc_now

_TOTP_CODE_RE = re.compile(r"^\d{6}$")
_RECOVERY_CODE_RE = re.compile(r"^[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}$")


class MFAService:
    """Manages TOTP enrollment, activation, replay-protected verification, and recovery codes."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.repo = MFARepository(db)
        self.audit = AuditService(db)

    def setup_totp(
        self, user: User, ip_address: str | None = None, *, mfa_verified: bool = False
    ) -> dict[str, str]:
        """Generate a new encrypted TOTP secret and provisioning URI (not active until verified)."""
        existing = self.repo.get_credential(user.id)
        if existing is not None and existing.is_enabled and not mfa_verified:
            raise ForbiddenException(
                message=(
                    "MFA is already enabled. Verify your current MFA factor before re-enrolling."
                )
            )
        raw_secret = pyotp.random_base32()
        encrypted = encrypt_mfa_secret(raw_secret, settings=self.settings)
        self.repo.upsert_credential(user.id, encrypted)

        account_label = user.email or user.mobile_number or str(user.id)
        totp = pyotp.TOTP(raw_secret)
        provisioning_uri = totp.provisioning_uri(
            name=account_label,
            issuer_name=self.settings.APP_NAME,
        )
        self.audit.log_action(
            actor_id=user.id,
            target_entity_type="mfa_credential",
            target_entity_id=user.id,
            action="mfa.setup_initiated",
            ip_address=ip_address,
        )
        return {
            "secret": raw_secret,
            "provisioning_uri": provisioning_uri,
        }

    def activate_totp(
        self,
        user: User,
        code: str,
        ip_address: str | None = None,
        *,
        mfa_verified: bool = False,
    ) -> list[str]:
        """Verify initial TOTP code, enable MFA, and issue 10 single-use recovery codes."""
        enforce_rate_limit(
            bucket="mfa_activate",
            key=str(user.id),
            max_requests=5,
            window_seconds=300,
            settings=self.settings,
        )
        cred = self.repo.get_credential(user.id)
        if cred is None:
            raise AppException(
                message="MFA setup has not been initiated.",
                code="MFA_NOT_SETUP",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if cred.is_enabled and not mfa_verified:
            raise ForbiddenException(
                message="MFA is already enabled and verified. Re-authenticate with MFA first."
            )

        secret = decrypt_mfa_secret(cred.encrypted_secret, settings=self.settings)
        totp = pyotp.TOTP(secret)
        if not totp.verify(code.strip(), valid_window=1):
            raise AppException(
                message="Invalid verification code.",
                code="INVALID_MFA_CODE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        now = utc_now()
        cred.is_enabled = True
        cred.verified_at = now
        cred.last_used_timestep = int(now.timestamp()) // totp.interval

        plain_codes = [
            f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}" for _ in range(10)
        ]
        hashed_codes = [hash_password(c) for c in plain_codes]
        self.repo.replace_recovery_codes(user.id, hashed_codes)
        self.db.flush()

        self.audit.log_action(
            actor_id=user.id,
            target_entity_type="mfa_credential",
            target_entity_id=user.id,
            action="mfa.activated",
            ip_address=ip_address,
        )
        return plain_codes

    def verify_totp_or_recovery(
        self,
        *,
        user_id: UUID,
        code: str,
        ip_address: str | None = None,
    ) -> str:
        """Verify TOTP code (with replay protection) or single-use recovery code."""
        enforce_rate_limit(
            bucket="mfa_verify",
            key=str(user_id),
            max_requests=5,
            window_seconds=300,
            settings=self.settings,
        )

        cred = self.repo.get_credential(user_id)
        if cred is None or not cred.is_enabled:
            raise AppException(
                message="MFA is not enabled for this account.",
                code="MFA_NOT_ENABLED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        cleaned = code.strip()
        secret = decrypt_mfa_secret(cred.encrypted_secret, settings=self.settings)
        totp = pyotp.TOTP(secret)
        now = utc_now()
        current_step = int(now.timestamp()) // totp.interval

        # Try TOTP across valid_window=1 (-1, 0, +1) while preventing replay of used timestep
        if _TOTP_CODE_RE.fullmatch(cleaned):
            for offset in (-1, 0, 1):
                candidate_step = current_step + offset
                if (
                    cred.last_used_timestep is not None
                    and candidate_step <= cred.last_used_timestep
                ):
                    continue
                if totp.verify(
                    cleaned, for_time=now.timestamp() + (offset * totp.interval), valid_window=0
                ):
                    cred.last_used_timestep = candidate_step
                    self.db.flush()
                    self.audit.log_action(
                        actor_id=user_id,
                        target_entity_type="mfa_credential",
                        target_entity_id=user_id,
                        action="mfa.verified_totp",
                        ip_address=ip_address,
                    )
                    return "totp"

        # Only run Argon2id checks when input matches the recovery-code format (XXXX-XXXX)
        # to avoid up to 10x 64 MiB Argon2id evaluations on invalid TOTP guesses.
        if _RECOVERY_CODE_RE.fullmatch(cleaned):
            unused_codes = self.repo.list_unused_recovery_codes(user_id)
            normalized_rc = cleaned.upper()
            for rc in unused_codes:
                if verify_password(normalized_rc, rc.code_hash):
                    rc.used_at = now
                    self.db.flush()
                    self.audit.log_action(
                        actor_id=user_id,
                        target_entity_type="mfa_credential",
                        target_entity_id=user_id,
                        action="mfa.verified_recovery_code",
                        ip_address=ip_address,
                    )
                    return "recovery_code"

        self.audit.record_security_event(
            user_id=user_id,
            event_type="mfa_verification_failed",
            severity="warning",
            ip_address=ip_address,
        )
        self.db.commit()
        raise AppException(
            message="Invalid MFA or recovery code.",
            code="INVALID_MFA_CODE",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    def disable_mfa(
        self, user: User, ip_address: str | None = None, *, is_super_admin: bool = False
    ) -> None:
        """Disable MFA (blocked for accounts where MFA is mandatory, e.g., Super Admin)."""
        if user.is_mfa_enforced or is_super_admin:
            raise ForbiddenException(
                message="MFA is mandatory for your account policy and cannot be disabled."
            )
        cred = self.repo.get_credential(user.id)
        if cred is not None:
            cred.is_enabled = False
            self.db.flush()
        self.audit.log_action(
            actor_id=user.id,
            target_entity_type="mfa_credential",
            target_entity_id=user.id,
            action="mfa.disabled",
            ip_address=ip_address,
        )
