"""Server-managed session lifecycle, refresh rotation, and reuse detection."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import NotFoundException, UnauthorizedException
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_secret_token,
)
from app.models.identity import AccountStatus, User
from app.models.session import UserSession
from app.repositories.session_repo import SessionRepository
from app.repositories.user_repo import UserRepository
from app.services.audit_service import AuditService
from app.utils.datetime import utc_now


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


class SessionService:
    """Manages server-side sessions, access/refresh tokens, and revocation."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.repo = SessionRepository(db)
        self.user_repo = UserRepository(db)
        self.audit = AuditService(db)

    def create_session(
        self,
        *,
        user: User,
        mfa_verified: bool,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[UserSession, str, str, str]:
        """Create a server-side session and return (session, access, refresh, csrf)."""
        now = utc_now()
        raw_session_token = generate_opaque_token(32)
        raw_refresh_token = generate_opaque_token(48)
        csrf_token = generate_opaque_token(24)

        device_info = (user_agent or "Unknown device")[:150]
        session = UserSession(
            user_id=user.id,
            session_token_hash=hash_secret_token(raw_session_token, settings=self.settings),
            refresh_token_hash=hash_secret_token(raw_refresh_token, settings=self.settings),
            mfa_verified=mfa_verified,
            ip_address=ip_address,
            user_agent=user_agent[:500] if user_agent else None,
            device_info=device_info,
            expires_at=now + timedelta(hours=self.settings.SESSION_ABSOLUTE_LIFETIME_HOURS),
            idle_expires_at=now + timedelta(minutes=self.settings.SESSION_IDLE_TIMEOUT_MINUTES),
            last_active_at=now,
            last_mfa_at=now if mfa_verified else None,
        )
        self.repo.create(session)
        access_token = create_access_token(
            user_id=user.id,
            session_id=session.id,
            mfa_verified=mfa_verified,
            settings=self.settings,
        )
        return session, access_token, raw_refresh_token, csrf_token

    def validate_session(self, session_id: UUID) -> UserSession:
        """Verify session exists, is unrevoked, and within idle & absolute lifetimes."""
        session = self.repo.get_by_id(session_id)
        if session is None or session.revoked_at is not None:
            raise UnauthorizedException(message="Session is invalid or has been revoked.")

        now = utc_now()
        if _as_utc(session.expires_at) <= now:
            self.repo.revoke_session(session.id, "absolute_expired")
            raise UnauthorizedException(message="Session has expired. Please sign in again.")

        if _as_utc(session.idle_expires_at) <= now:
            self.repo.revoke_session(session.id, "idle_expired")
            raise UnauthorizedException(message="Session expired due to inactivity.")

        # Slide idle timeout forward when last touch is older than 60s
        # to avoid unnecessary UPDATE + WAL commits on every read request.
        last_active = _as_utc(session.last_active_at) if session.last_active_at else None
        if last_active is None or (now - last_active) >= timedelta(seconds=60):
            session.last_active_at = now
            session.idle_expires_at = now + timedelta(
                minutes=self.settings.SESSION_IDLE_TIMEOUT_MINUTES
            )
            self.db.flush()
        return session

    def rotate_refresh_token(
        self,
        *,
        raw_refresh_token: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[UserSession, User, str, str, str]:
        """Rotate refresh token; revoke entire session immediately on token reuse."""
        token_hash = hash_secret_token(raw_refresh_token, settings=self.settings)

        # Reuse detection: check if a previously rotated token was replayed (locked for atomicity)
        reused_session = self.repo.get_by_previous_refresh_hash(token_hash, for_update=True)
        if reused_session is not None:
            self.repo.revoke_session(reused_session.id, "refresh_token_reuse_detected")
            self.audit.record_security_event(
                user_id=reused_session.user_id,
                event_type="refresh_token_reuse_detected",
                severity="critical",
                ip_address=ip_address,
                user_agent=user_agent,
                metadata={"session_id": str(reused_session.id)},
            )
            self.db.commit()
            raise UnauthorizedException(
                message="Security alert: session revoked due to token reuse."
            )

        session = self.repo.get_by_refresh_hash(token_hash, for_update=True)
        if session is None or session.revoked_at is not None:
            raise UnauthorizedException(message="Invalid or revoked refresh token.")

        now = utc_now()
        if _as_utc(session.expires_at) <= now or _as_utc(session.idle_expires_at) <= now:
            self.repo.revoke_session(session.id, "expired")
            raise UnauthorizedException(message="Session has expired.")

        user = self.user_repo.get_by_id(session.user_id)
        if user is None or user.status != AccountStatus.ACTIVE.value:
            self.repo.revoke_session(session.id, "account_inactive")
            raise UnauthorizedException(message="Account is not active.")

        new_refresh_token = generate_opaque_token(48)
        new_csrf_token = generate_opaque_token(24)
        session.previous_refresh_token_hash = session.refresh_token_hash
        session.refresh_token_hash = hash_secret_token(new_refresh_token, settings=self.settings)
        session.last_active_at = now
        session.idle_expires_at = now + timedelta(
            minutes=self.settings.SESSION_IDLE_TIMEOUT_MINUTES
        )
        self.db.flush()

        new_access_token = create_access_token(
            user_id=user.id,
            session_id=session.id,
            mfa_verified=session.mfa_verified,
            settings=self.settings,
        )
        return session, user, new_access_token, new_refresh_token, new_csrf_token

    def revoke_session(self, session_id: UUID, actor_id: UUID, reason: str) -> None:
        session = self.repo.get_by_id(session_id)
        if session is None or session.user_id != actor_id:
            raise NotFoundException(message="Session not found.")
        self.repo.revoke_session(session_id, reason)
        self.audit.log_action(
            actor_id=actor_id,
            target_entity_type="user_session",
            target_entity_id=session_id,
            action="session.revoked",
            details={"reason": reason},
        )

    def revoke_all_for_user(
        self,
        user_id: UUID,
        actor_id: UUID,
        reason: str,
        *,
        except_session_id: UUID | None = None,
    ) -> int:
        count = self.repo.revoke_all_for_user(user_id, reason, except_session_id=except_session_id)
        self.audit.log_action(
            actor_id=actor_id,
            target_entity_type="user",
            target_entity_id=user_id,
            action="sessions.revoked_all",
            details={"reason": reason, "count": count},
        )
        return count
