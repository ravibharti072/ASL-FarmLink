"""Authentication, CSRF, MFA, recent-auth, and RBAC FastAPI dependencies."""

import hmac
from datetime import UTC, timedelta
from uuid import UUID

import jwt
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import ForbiddenException, UnauthorizedException
from app.core.security import UserRole, decode_access_token
from app.dependencies.db import get_db_session
from app.models.identity import AccountStatus
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.repositories.session_repo import MFARepository
from app.repositories.user_repo import UserRepository
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.services.session_service import SessionService
from app.utils.datetime import utc_now

ACCESS_COOKIE_NAME = "asl_access_token"
REFRESH_COOKIE_NAME = "asl_refresh_token"
CSRF_COOKIE_NAME = "asl_csrf_token"
STATE_CHANGING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _extract_bearer_or_cookie(request: Request) -> tuple[str | None, bool]:
    """Return (token, used_cookie) preferring Authorization header over HttpOnly cookie."""
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header[7:].strip(), False
    cookie_token = request.cookies.get(ACCESS_COOKIE_NAME)
    if cookie_token:
        return cookie_token, True
    return None, False


def _enforce_csrf_if_cookie(request: Request, used_cookie: bool) -> None:
    """Enforce double-submit CSRF header on cookie-authenticated state-changing requests."""
    if not used_cookie or request.method not in STATE_CHANGING_METHODS:
        return
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
    csrf_header = request.headers.get("X-CSRF-Token")
    if (
        not csrf_cookie
        or not csrf_header
        or not hmac.compare_digest(csrf_cookie.encode("utf-8"), csrf_header.encode("utf-8"))
    ):
        raise ForbiddenException(message="CSRF token missing or invalid.")


def get_current_actor_allowing_pending_mfa(
    request: Request,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedActor:
    """Authenticate request against JWT + active server-side session (allows pending MFA)."""
    raw_token, used_cookie = _extract_bearer_or_cookie(request)
    if not raw_token:
        raise UnauthorizedException(message="Authentication required.")

    _enforce_csrf_if_cookie(request, used_cookie)

    try:
        payload = decode_access_token(raw_token, settings=settings)
        user_id = UUID(str(payload["sub"]))
        session_id = UUID(str(payload["sid"]))
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise UnauthorizedException(message="Invalid or expired access token.") from exc

    session_service = SessionService(db, settings=settings)
    session = session_service.validate_session(session_id)
    if session.user_id != user_id:
        raise UnauthorizedException(message="Session subject mismatch.")

    user = UserRepository(db).get_by_id(user_id)
    if user is None or user.status != AccountStatus.ACTIVE.value:
        raise UnauthorizedException(message="Account is not active.")

    role_repo = RoleRepository(db)
    scope_repo = ScopeRepository(db)
    roles = role_repo.get_user_roles(user.id)
    perms = role_repo.get_user_effective_permissions(user.id)
    scopes = tuple((s.scope_type, s.scope_id) for s in scope_repo.list_user_scopes(user.id))

    return AuthenticatedActor(
        user=user,
        session_id=session.id,
        mfa_verified=session.mfa_verified,
        role_slugs=frozenset(r.slug for r in roles if r.is_active),
        permissions=frozenset(perms),
        scopes=scopes,
    )


def require_authenticated_actor(
    actor: AuthenticatedActor = Depends(get_current_actor_allowing_pending_mfa),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedActor:
    """Require an authenticated actor whose MFA verification (if required) is complete."""
    mfa_cred = MFARepository(db).get_credential(actor.user.id)
    mfa_enabled = bool(mfa_cred and mfa_cred.is_enabled)
    mfa_required = mfa_enabled or (
        not settings.is_development
        and (actor.is_super_admin or actor.user.is_mfa_enforced)
    )

    if mfa_required and not actor.mfa_verified:
        raise ForbiddenException(
            message="Multi-factor authentication verification is required to access this resource."
        )
    return actor


def require_recent_auth(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedActor:
    """Require recent authentication (or MFA verification) for sensitive security actions."""
    session = SessionService(db, settings=settings).repo.get_by_id(actor.session_id)
    if session is None:
        raise UnauthorizedException(message="Session not found.")
    ref_time = session.last_mfa_at or session.created_at
    if ref_time.tzinfo is None:
        ref_time = ref_time.replace(tzinfo=UTC)
    if utc_now() - ref_time > timedelta(minutes=settings.RECENT_AUTH_WINDOW_MINUTES):
        raise ForbiddenException(
            message="Recent authentication is required for this sensitive security action."
        )
    return actor


def require_permissions(*permission_codes: str):
    """Enforce that the authenticated actor holds ALL specified permissions."""

    def _dependency(
        request: Request,
        actor: AuthenticatedActor = Depends(require_authenticated_actor),
        db: Session = Depends(get_db_session),
    ) -> AuthenticatedActor:
        missing = [code for code in permission_codes if not actor.has_permission(code)]
        if missing:
            AuditService(db).record_security_event(
                user_id=actor.user.id,
                event_type="unauthorized_permission_attempt",
                severity="warning",
                ip_address=request.client.host if request.client else None,
                user_agent=request.headers.get("User-Agent"),
                metadata={"path": request.url.path, "missing_permissions": missing},
            )
            db.commit()
            raise ForbiddenException(message="You do not have permission to perform this action.")
        return actor

    return _dependency


def require_roles(*roles: UserRole):
    """Enforce that the authenticated actor holds at least one of the given role slugs."""
    allowed = {r.value for r in roles}

    def _dependency(
        actor: AuthenticatedActor = Depends(require_authenticated_actor),
    ) -> AuthenticatedActor:
        if not (actor.role_slugs & allowed) and not actor.is_super_admin:
            raise ForbiddenException(message="Role authorization failed.")
        return actor

    return _dependency
