"""Authentication workflows: password login, OTP login, MFA, password reset, invitations."""

from datetime import UTC, timedelta
from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import (
    AppException,
    ForbiddenException,
    ServiceUnavailableException,
    UnauthorizedException,
)
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    UserRole,
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_secret_token,
    normalize_email,
    normalize_mobile,
    validate_password_strength,
    verify_password,
)
from app.models.identity import (
    AccountStatus,
    InvitationStatus,
    User,
    UserProfile,
)
from app.models.session import LoginAttempt, OTPPurpose, PasswordResetToken, UserSession
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.repositories.session_repo import (
    LoginAttemptRepository,
    MFARepository,
    PasswordResetRepository,
)
from app.repositories.user_repo import InvitationRepository, UserRepository
from app.services.audit_service import AuditService
from app.services.mfa_service import MFAService
from app.services.otp_service import OTPService
from app.services.session_service import SessionService
from app.utils.datetime import utc_now

_DUMMY_PASSWORD_HASH = hash_password("DummyTimingEqualization#2026")


def _as_utc(dt):
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


class AuthService:
    """Orchestrates authentication flows and security policies."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.user_repo = UserRepository(db)
        self.role_repo = RoleRepository(db)
        self.scope_repo = ScopeRepository(db)
        self.invitation_repo = InvitationRepository(db)
        self.mfa_repo = MFARepository(db)
        self.reset_repo = PasswordResetRepository(db)
        self.attempt_repo = LoginAttemptRepository(db)
        self.session_service = SessionService(db, settings=self.settings)
        self.mfa_service = MFAService(db, settings=self.settings)
        self.otp_service = OTPService(db, settings=self.settings)
        self.audit = AuditService(db)

    def _assert_account_can_login(self, user: User) -> None:
        now = utc_now()
        if user.locked_until is not None and _as_utc(user.locked_until) > now:
            raise AppException(
                message="Account is temporarily locked due to multiple failed attempts.",
                code="ACCOUNT_LOCKED",
                status_code=status.HTTP_423_LOCKED,
            )
        if user.status == AccountStatus.SUSPENDED.value:
            raise ForbiddenException(message="Account is suspended. Contact an administrator.")
        if user.status == AccountStatus.DEACTIVATED.value:
            raise ForbiddenException(message="Account is deactivated.")
        if user.status == AccountStatus.PENDING_APPROVAL.value:
            raise ForbiddenException(message="Account is pending administrative approval.")
        if user.status == AccountStatus.PENDING_VERIFICATION.value:
            raise ForbiddenException(message="Account verification is pending.")
        if user.status == AccountStatus.INVITED.value:
            raise ForbiddenException(
                message="Please accept your invitation to activate your account."
            )

    def _record_failed_attempt(
        self,
        *,
        identifier: str,
        user: User | None,
        method: str,
        reason: str,
        ip_address: str | None,
        user_agent: str | None,
    ) -> None:
        self.attempt_repo.record(
            LoginAttempt(
                identifier=identifier,
                user_id=user.id if user else None,
                auth_method=method,
                success=False,
                failure_reason=reason,
                ip_address=ip_address,
                user_agent=user_agent[:500] if user_agent else None,
            )
        )
        if user is not None:
            from sqlalchemy import update

            self.db.execute(
                update(User)
                .where(User.id == user.id)
                .values(failed_login_count=User.failed_login_count + 1)
                .execution_options(synchronize_session=False)
            )
            self.db.refresh(user, attribute_names=["failed_login_count"])
            if user.failed_login_count >= self.settings.LOGIN_MAX_FAILED_ATTEMPTS:
                user.locked_until = utc_now() + timedelta(
                    minutes=self.settings.LOGIN_LOCKOUT_MINUTES
                )
                self.audit.record_security_event(
                    user_id=user.id,
                    event_type="account_temporarily_locked",
                    severity="warning",
                    ip_address=ip_address,
                    user_agent=user_agent,
                    metadata={"failed_count": user.failed_login_count},
                )
        self.db.commit()

    def _finalize_login(
        self,
        *,
        user: User,
        method: str,
        ip_address: str | None,
        user_agent: str | None,
    ) -> dict[str, object]:
        user.failed_login_count = 0
        user.locked_until = None
        user.last_login_at = utc_now()

        roles = self.role_repo.get_user_roles(user.id)
        role_slugs = {r.slug for r in roles}
        mfa_cred = self.mfa_repo.get_credential(user.id)
        mfa_enabled = bool(mfa_cred and mfa_cred.is_enabled)
        mfa_required = mfa_enabled or (
            not self.settings.is_development
            and (user.is_mfa_enforced or UserRole.SUPER_ADMIN.value in role_slugs)
        )

        # If MFA is mandatory/enabled, session starts with mfa_verified=False until TOTP check
        session, access_token, refresh_token, csrf_token = self.session_service.create_session(
            user=user,
            mfa_verified=not mfa_required,
            ip_address=ip_address,
            user_agent=user_agent,
        )

        self.attempt_repo.record(
            LoginAttempt(
                identifier=user.email or user.mobile_number or str(user.id),
                user_id=user.id,
                auth_method=method,
                success=True,
                ip_address=ip_address,
                user_agent=user_agent[:500] if user_agent else None,
            )
        )
        self.audit.log_action(
            actor_id=user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="auth.login_success",
            ip_address=ip_address,
            details={"method": method, "mfa_required": mfa_required, "mfa_enabled": mfa_enabled},
        )

        return {
            "user": user,
            "session": session,
            "access_token": access_token,
            "refresh_token": refresh_token,
            "csrf_token": csrf_token,
            "mfa_required": mfa_required,
            "mfa_enrollment_required": mfa_required and not mfa_enabled,
        }

    def login_with_password(
        self,
        *,
        identifier: str,
        password: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict[str, object]:
        normalized = (
            normalize_email(identifier)
            if "@" in identifier
            else (normalize_mobile(identifier) or identifier.strip())
        )
        enforce_rate_limit(
            bucket="login_ip",
            key=ip_address or "unknown",
            max_requests=20,
            window_seconds=300,
            settings=self.settings,
        )
        enforce_rate_limit(
            bucket="login_id",
            key=normalized or "empty",
            max_requests=10,
            window_seconds=300,
            settings=self.settings,
        )

        user = self.user_repo.get_by_identifier(normalized or "")
        if user is None or not user.password_hash:
            verify_password(password, _DUMMY_PASSWORD_HASH)
            self._record_failed_attempt(
                identifier=normalized or "",
                user=user,
                method="password",
                reason="invalid_credentials",
                ip_address=ip_address,
                user_agent=user_agent,
            )
            raise UnauthorizedException(message="Invalid credentials.")

        if not verify_password(password, user.password_hash):
            if user.locked_until is not None and _as_utc(user.locked_until) > utc_now():
                raise AppException(
                    message="Account is temporarily locked due to multiple failed attempts.",
                    code="ACCOUNT_LOCKED",
                    status_code=status.HTTP_423_LOCKED,
                )
            self._record_failed_attempt(
                identifier=normalized or "",
                user=user,
                method="password",
                reason="invalid_password",
                ip_address=ip_address,
                user_agent=user_agent,
            )
            raise UnauthorizedException(message="Invalid credentials.")

        self._assert_account_can_login(user)

        return self._finalize_login(
            user=user, method="password", ip_address=ip_address, user_agent=user_agent
        )

    def verify_otp_login(
        self,
        *,
        identifier: str,
        otp_code: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict[str, object]:
        challenge = self.otp_service.verify_otp(
            identifier=identifier,
            otp_code=otp_code,
            purpose=OTPPurpose.LOGIN.value,
            ip_address=ip_address,
        )
        if challenge.user_id is None:
            raise UnauthorizedException(message="Invalid credentials.")

        user = self.user_repo.get_by_id(challenge.user_id)
        if user is None:
            raise UnauthorizedException(message="Invalid credentials.")
        self._assert_account_can_login(user)

        if user.mobile_number and not user.mobile_verified:
            user.mobile_verified = True
            self.db.flush()

        return self._finalize_login(
            user=user, method="otp", ip_address=ip_address, user_agent=user_agent
        )

    def complete_mfa_challenge(
        self,
        *,
        user: User,
        session: UserSession,
        code: str,
        ip_address: str | None = None,
    ) -> str:
        """Verify TOTP/recovery code and upgrade current session to mfa_verified=True."""
        self.mfa_service.verify_totp_or_recovery(user_id=user.id, code=code, ip_address=ip_address)
        now = utc_now()
        session.mfa_verified = True
        session.last_mfa_at = now
        self.db.flush()
        return create_access_token(
            user_id=user.id,
            session_id=session.id,
            mfa_verified=True,
            settings=self.settings,
        )

    def request_password_reset(
        self, *, identifier: str, ip_address: str | None = None
    ) -> dict[str, str]:
        normalized = (
            normalize_email(identifier)
            if "@" in identifier
            else (normalize_mobile(identifier) or identifier.strip())
        )
        enforce_rate_limit(
            bucket="pwd_reset",
            key=f"{normalized}:{ip_address or 'unknown'}",
            max_requests=3,
            window_seconds=300,
            settings=self.settings,
        )

        # Fail closed before user lookup when notification delivery is disabled in production
        # (prevents both dead reset tokens and account enumeration oracles).
        if self.settings.is_production and not self.settings.NOTIFICATIONS_ENABLED:
            raise ServiceUnavailableException(
                message=(
                    "Self-service password reset delivery is not enabled yet. "
                    "Please contact your ASL FarmLink administrator for a reset."
                )
            )

        user = self.user_repo.get_by_identifier(normalized or "")
        if user is not None and user.status == AccountStatus.ACTIVE.value:
            raw_token = generate_opaque_token(32)
            reset_token = PasswordResetToken(
                user_id=user.id,
                token_hash=hash_secret_token(raw_token, settings=self.settings),
                expires_at=utc_now()
                + timedelta(minutes=self.settings.PASSWORD_RESET_EXPIRE_MINUTES),
                requested_ip=ip_address,
            )
            self.reset_repo.create(reset_token)
            if self.settings.NOTIFICATIONS_ENABLED:
                from app.integrations.notifications import NotificationClient

                try:
                    NotificationClient(settings=self.settings).send_password_reset_notification(
                        full_name=user.full_name,
                        email=user.email,
                        mobile_number=user.mobile_number,
                        raw_token=raw_token,
                    )
                except ServiceUnavailableException:
                    # Keep generic response to avoid account enumeration oracle.
                    pass
            self.audit.log_action(
                actor_id=user.id,
                target_entity_type="password_reset_token",
                target_entity_id=reset_token.id,
                action="auth.password_reset_requested",
                ip_address=ip_address,
            )

        return {
            "message": (
                "If an active account matches that identifier, "
                "password reset instructions have been initiated."
            )
        }

    def reset_password(
        self, *, raw_token: str, new_password: str, ip_address: str | None = None
    ) -> None:
        violations = validate_password_strength(new_password, settings=self.settings)
        if violations:
            raise AppException(
                message=" ".join(violations),
                code="WEAK_PASSWORD",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        token_hash = hash_secret_token(raw_token.strip(), settings=self.settings)
        token_rec = self.reset_repo.get_by_token_hash(token_hash)
        now = utc_now()
        if token_rec is None or not self.reset_repo.consume_if_valid(token_rec.id, now):
            raise AppException(
                message="Password reset token is invalid or has expired.",
                code="INVALID_RESET_TOKEN",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        user = self.user_repo.get_by_id(token_rec.user_id)
        if user is None:
            raise UnauthorizedException(message="User account not found.")

        user.password_hash = hash_password(new_password)
        user.last_password_change_at = now
        user.failed_login_count = 0
        user.locked_until = None
        self.db.flush()

        # Revoke all existing sessions after password reset
        self.session_service.revoke_all_for_user(user.id, actor_id=user.id, reason="password_reset")
        self.audit.log_action(
            actor_id=user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="auth.password_reset_completed",
            ip_address=ip_address,
        )

    def change_password(
        self,
        *,
        user: User,
        current_password: str,
        new_password: str,
        current_session_id: UUID,
        ip_address: str | None = None,
    ) -> None:
        if not user.password_hash or not verify_password(current_password, user.password_hash):
            raise UnauthorizedException(message="Current password is incorrect.")

        violations = validate_password_strength(new_password, settings=self.settings)
        if violations:
            raise AppException(
                message=" ".join(violations),
                code="WEAK_PASSWORD",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        user.password_hash = hash_password(new_password)
        user.last_password_change_at = utc_now()
        self.db.flush()

        # Revoke other sessions on password change
        self.session_service.revoke_all_for_user(
            user.id,
            actor_id=user.id,
            reason="password_changed",
            except_session_id=current_session_id,
        )
        self.audit.log_action(
            actor_id=user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="auth.password_changed",
            ip_address=ip_address,
        )

    def accept_invitation(
        self,
        *,
        raw_token: str,
        password: str,
        preferred_language: str = "en",
        ip_address: str | None = None,
    ) -> User:
        violations = validate_password_strength(password, settings=self.settings)
        if violations:
            raise AppException(
                message=" ".join(violations),
                code="WEAK_PASSWORD",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        token_hash = hash_secret_token(raw_token.strip(), settings=self.settings)
        invitation = self.invitation_repo.get_by_token_hash(token_hash)
        now = utc_now()
        if (
            invitation is None
            or invitation.status != InvitationStatus.PENDING.value
            or _as_utc(invitation.expires_at) <= now
        ):
            raise AppException(
                message="Invitation is invalid, expired, or already used.",
                code="INVALID_INVITATION",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        # Ensure no duplicate account already exists
        if invitation.email and self.user_repo.get_by_email(invitation.email):
            raise AppException(
                message="An account with this email already exists.",
                code="CONFLICT",
                status_code=status.HTTP_409_CONFLICT,
            )
        if invitation.mobile_number and self.user_repo.get_by_mobile(invitation.mobile_number):
            raise AppException(
                message="An account with this mobile number already exists.",
                code="CONFLICT",
                status_code=status.HTTP_409_CONFLICT,
            )

        user = User(
            full_name=invitation.full_name,
            email=invitation.email,
            mobile_number=invitation.mobile_number,
            account_category=invitation.account_category,
            status=AccountStatus.ACTIVE.value,
            preferred_language=preferred_language,
            password_hash=hash_password(password),
            email_verified=bool(invitation.email),
            mobile_verified=False,
            created_by=invitation.invited_by,
        )
        self.user_repo.create(user, UserProfile())

        # Grant ONLY administrator-approved roles and scopes from invitation
        role_uuids = [UUID(r) for r in invitation.role_ids]
        self.role_repo.replace_user_roles(user.id, role_uuids, assigned_by=invitation.invited_by)
        scope_pairs = [(s["scope_type"], s["scope_id"]) for s in invitation.scopes]
        if scope_pairs:
            self.scope_repo.replace_user_scopes(
                user.id, scope_pairs, created_by=invitation.invited_by
            )

        invitation.status = InvitationStatus.ACCEPTED.value
        invitation.accepted_at = now
        invitation.accepted_user_id = user.id
        self.db.flush()

        self.audit.log_action(
            actor_id=user.id,
            target_entity_type="user_invitation",
            target_entity_id=invitation.id,
            action="invitation.accepted",
            ip_address=ip_address,
            details={"created_user_id": str(user.id)},
        )
        return user
