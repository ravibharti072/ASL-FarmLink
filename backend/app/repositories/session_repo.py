"""Repositories for sessions, OTP challenges, MFA, password resets, and login attempts."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import desc, select, update
from sqlalchemy.orm import Session

from app.models.session import (
    LoginAttempt,
    MFACredential,
    MFARecoveryCode,
    OTPChallenge,
    PasswordResetToken,
    UserSession,
)
from app.utils.datetime import utc_now


class SessionRepository:
    """Data access for UserSession."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, session: UserSession) -> UserSession:
        self.db.add(session)
        self.db.flush()
        return session

    def get_by_id(self, session_id: UUID) -> UserSession | None:
        return self.db.scalar(select(UserSession).where(UserSession.id == session_id))

    def get_by_refresh_hash(
        self, refresh_hash: str, *, for_update: bool = False
    ) -> UserSession | None:
        stmt = select(UserSession).where(UserSession.refresh_token_hash == refresh_hash)
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def get_by_previous_refresh_hash(
        self, refresh_hash: str, *, for_update: bool = False
    ) -> UserSession | None:
        stmt = select(UserSession).where(UserSession.previous_refresh_token_hash == refresh_hash)
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def list_active_for_user(self, user_id: UUID) -> list[UserSession]:
        now = utc_now()
        return list(
            self.db.scalars(
                select(UserSession)
                .where(
                    UserSession.user_id == user_id,
                    UserSession.revoked_at.is_(None),
                    UserSession.expires_at > now,
                )
                .order_by(desc(UserSession.last_active_at))
            ).all()
        )

    def revoke_session(self, session_id: UUID, reason: str) -> None:
        self.db.execute(
            update(UserSession)
            .where(UserSession.id == session_id, UserSession.revoked_at.is_(None))
            .values(revoked_at=utc_now(), revoked_reason=reason)
        )
        self.db.flush()

    def revoke_all_for_user(
        self, user_id: UUID, reason: str, *, except_session_id: UUID | None = None
    ) -> int:
        stmt = (
            update(UserSession)
            .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
            .values(revoked_at=utc_now(), revoked_reason=reason)
        )
        if except_session_id is not None:
            stmt = stmt.where(UserSession.id != except_session_id)
        result = self.db.execute(stmt)
        self.db.flush()
        return int(result.rowcount or 0)


class OTPRepository:
    """Data access for OTPChallenge."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, challenge: OTPChallenge) -> OTPChallenge:
        self.db.add(challenge)
        self.db.flush()
        return challenge

    def invalidate_previous(self, identifier: str, purpose: str) -> None:
        self.db.execute(
            update(OTPChallenge)
            .where(
                OTPChallenge.identifier == identifier,
                OTPChallenge.purpose == purpose,
                OTPChallenge.consumed_at.is_(None),
                OTPChallenge.invalidated_at.is_(None),
            )
            .values(invalidated_at=utc_now())
        )
        self.db.flush()

    def get_latest_active(self, identifier: str, purpose: str) -> OTPChallenge | None:
        return self.db.scalar(
            select(OTPChallenge)
            .where(
                OTPChallenge.identifier == identifier,
                OTPChallenge.purpose == purpose,
                OTPChallenge.consumed_at.is_(None),
                OTPChallenge.invalidated_at.is_(None),
            )
            .order_by(desc(OTPChallenge.created_at))
        )

    def consume_if_active(self, challenge_id: UUID, expected_hash: str) -> bool:
        """Atomically consume an OTP challenge if unconsumed, uninvalidated, and unexpired."""
        now = utc_now()
        result = self.db.execute(
            update(OTPChallenge)
            .where(
                OTPChallenge.id == challenge_id,
                OTPChallenge.otp_hash == expected_hash,
                OTPChallenge.consumed_at.is_(None),
                OTPChallenge.invalidated_at.is_(None),
                OTPChallenge.expires_at > now,
                OTPChallenge.attempts < OTPChallenge.max_attempts,
            )
            .values(consumed_at=now)
            .execution_options(synchronize_session=False)
        )
        self.db.flush()
        return int(result.rowcount or 0) == 1


class MFARepository:
    """Data access for MFACredential and MFARecoveryCode."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_credential(self, user_id: UUID) -> MFACredential | None:
        return self.db.scalar(select(MFACredential).where(MFACredential.user_id == user_id))

    def upsert_credential(self, user_id: UUID, encrypted_secret: str) -> MFACredential:
        cred = self.get_credential(user_id)
        if cred is None:
            cred = MFACredential(
                user_id=user_id,
                encrypted_secret=encrypted_secret,
                is_enabled=False,
            )
            self.db.add(cred)
        else:
            cred.encrypted_secret = encrypted_secret
            cred.is_enabled = False
            cred.verified_at = None
            cred.last_used_timestep = None
        self.db.flush()
        return cred

    def list_unused_recovery_codes(self, user_id: UUID) -> list[MFARecoveryCode]:
        return list(
            self.db.scalars(
                select(MFARecoveryCode).where(
                    MFARecoveryCode.user_id == user_id,
                    MFARecoveryCode.used_at.is_(None),
                )
            ).all()
        )

    def replace_recovery_codes(self, user_id: UUID, code_hashes: list[str]) -> None:
        from sqlalchemy import delete

        self.db.execute(delete(MFARecoveryCode).where(MFARecoveryCode.user_id == user_id))
        for ch in code_hashes:
            self.db.add(MFARecoveryCode(user_id=user_id, code_hash=ch))
        self.db.flush()


class PasswordResetRepository:
    """Data access for PasswordResetToken."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, token: PasswordResetToken) -> PasswordResetToken:
        self.db.add(token)
        self.db.flush()
        return token

    def get_by_token_hash(self, token_hash: str) -> PasswordResetToken | None:
        return self.db.scalar(
            select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
        )

    def consume_if_valid(self, token_id: UUID, now: datetime) -> bool:
        result = self.db.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.id == token_id,
                PasswordResetToken.used_at.is_(None),
                PasswordResetToken.expires_at > now,
            )
            .values(used_at=now)
            .execution_options(synchronize_session=False)
        )
        self.db.flush()
        return int(result.rowcount or 0) == 1


class LoginAttemptRepository:
    """Data access for LoginAttempt."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def record(self, attempt: LoginAttempt) -> LoginAttempt:
        self.db.add(attempt)
        self.db.flush()
        return attempt

    def list_for_user(self, user_id: UUID, limit: int = 20) -> list[LoginAttempt]:
        return list(
            self.db.scalars(
                select(LoginAttempt)
                .where(LoginAttempt.user_id == user_id)
                .order_by(desc(LoginAttempt.created_at))
                .limit(limit)
            ).all()
        )
