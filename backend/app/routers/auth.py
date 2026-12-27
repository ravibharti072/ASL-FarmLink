"""Authentication, OTP, MFA, session, password, and invitation acceptance endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import UnauthorizedException
from app.dependencies.auth import (
    ACCESS_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    _enforce_csrf_if_cookie,
    get_current_actor_allowing_pending_mfa,
    require_authenticated_actor,
    require_recent_auth,
)
from app.dependencies.db import get_db_session
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.repositories.session_repo import MFARepository
from app.schemas.auth import (
    AcceptInvitationRequest,
    AuthenticatedUserSummary,
    AuthLoginResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    MFAActivateResponse,
    MFACodeRequest,
    MFASetupResponse,
    OTPRequestSchema,
    OTPVerifySchema,
    RefreshTokenRequest,
    ResetPasswordRequest,
    ScopeItem,
    SessionItemResponse,
)
from app.services.auth_service import AuthService
from app.services.authorization_service import AuthenticatedActor
from app.services.mfa_service import MFAService
from app.services.otp_service import OTPService
from app.services.session_service import SessionService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
    csrf_token: str,
    settings: Settings,
) -> None:
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/api/v1/auth",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE_NAME, path="/")
    response.delete_cookie(REFRESH_COOKIE_NAME, path="/api/v1/auth")
    response.delete_cookie(CSRF_COOKIE_NAME, path="/")


def _build_user_summary(
    db: Session,
    *,
    user_id: UUID,
    mfa_verified: bool,
) -> AuthenticatedUserSummary:
    from app.repositories.user_repo import UserRepository

    user = UserRepository(db).get_by_id(user_id)
    if user is None:
        raise UnauthorizedException(message="User account not found.")
    role_repo = RoleRepository(db)
    scope_repo = ScopeRepository(db)
    mfa_cred = MFARepository(db).get_credential(user.id)
    roles = role_repo.get_user_roles(user.id)
    perms = role_repo.get_user_effective_permissions(user.id)
    scopes = scope_repo.list_user_scopes(user.id)
    return AuthenticatedUserSummary(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        mobile_number=user.mobile_number,
        account_category=user.account_category,
        status=user.status,
        preferred_language=user.preferred_language,
        email_verified=user.email_verified,
        mobile_verified=user.mobile_verified,
        is_mfa_enforced=user.is_mfa_enforced,
        mfa_enabled=bool(mfa_cred and mfa_cred.is_enabled),
        mfa_verified=mfa_verified,
        roles=[r.slug for r in roles if r.is_active],
        permissions=perms,
        scopes=[ScopeItem(scope_type=s.scope_type, scope_id=s.scope_id) for s in scopes],
    )


@router.post("/login", response_model=AuthLoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthLoginResponse:
    result = AuthService(db, settings=settings).login_with_password(
        identifier=payload.identifier,
        password=payload.password,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_auth_cookies(
        response,
        access_token=str(result["access_token"]),
        refresh_token=str(result["refresh_token"]),
        csrf_token=str(result["csrf_token"]),
        settings=settings,
    )
    session = result["session"]
    summary = _build_user_summary(db, user_id=session.user_id, mfa_verified=session.mfa_verified)  # type: ignore[union-attr]
    return AuthLoginResponse(
        user=summary,
        mfa_required=bool(result["mfa_required"]),
        mfa_enrollment_required=bool(result["mfa_enrollment_required"]),
        access_token=str(result["access_token"]),
        csrf_token=str(result["csrf_token"]),
    )


@router.post("/otp/request")
def request_otp(
    payload: OTPRequestSchema,
    request: Request,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    return OTPService(db, settings=settings).request_otp(
        identifier=payload.identifier,
        purpose=payload.purpose,
        channel=payload.channel,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/otp/verify", response_model=AuthLoginResponse)
def verify_otp(
    payload: OTPVerifySchema,
    request: Request,
    response: Response,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthLoginResponse:
    result = AuthService(db, settings=settings).verify_otp_login(
        identifier=payload.identifier,
        otp_code=payload.otp_code,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_auth_cookies(
        response,
        access_token=str(result["access_token"]),
        refresh_token=str(result["refresh_token"]),
        csrf_token=str(result["csrf_token"]),
        settings=settings,
    )
    session = result["session"]
    summary = _build_user_summary(db, user_id=session.user_id, mfa_verified=session.mfa_verified)  # type: ignore[union-attr]
    return AuthLoginResponse(
        user=summary,
        mfa_required=bool(result["mfa_required"]),
        mfa_enrollment_required=bool(result["mfa_enrollment_required"]),
        access_token=str(result["access_token"]),
        csrf_token=str(result["csrf_token"]),
    )


@router.post("/refresh", response_model=AuthLoginResponse)
def refresh_session(
    request: Request,
    response: Response,
    payload: RefreshTokenRequest | None = None,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthLoginResponse:
    cookie_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if cookie_refresh:
        _enforce_csrf_if_cookie(request, used_cookie=True)
    raw_refresh = cookie_refresh or (payload.refresh_token if payload else None)
    if not raw_refresh:
        raise UnauthorizedException(message="Refresh token is required.")

    session, user, access_token, new_refresh, csrf_token = SessionService(
        db, settings=settings
    ).rotate_refresh_token(
        raw_refresh_token=raw_refresh,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("User-Agent"),
    )
    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=new_refresh,
        csrf_token=csrf_token,
        settings=settings,
    )
    summary = _build_user_summary(db, user_id=user.id, mfa_verified=session.mfa_verified)
    mfa_cred = MFARepository(db).get_credential(user.id)
    mfa_enabled = bool(mfa_cred and mfa_cred.is_enabled)
    mfa_required = mfa_enabled or (
        not settings.is_development
        and ("super_admin" in summary.roles or user.is_mfa_enforced)
    )
    return AuthLoginResponse(
        user=summary,
        mfa_required=mfa_required and not session.mfa_verified,
        mfa_enrollment_required=mfa_required and not mfa_enabled,
        access_token=access_token,
        csrf_token=csrf_token,
    )


@router.get("/me", response_model=AuthenticatedUserSummary)
def get_me(
    actor: AuthenticatedActor = Depends(get_current_actor_allowing_pending_mfa),
    db: Session = Depends(get_db_session),
) -> AuthenticatedUserSummary:
    user = actor.user
    mfa_cred = MFARepository(db).get_credential(user.id)
    return AuthenticatedUserSummary(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        mobile_number=user.mobile_number,
        account_category=user.account_category,
        status=user.status,
        preferred_language=user.preferred_language,
        email_verified=user.email_verified,
        mobile_verified=user.mobile_verified,
        is_mfa_enforced=user.is_mfa_enforced,
        mfa_enabled=bool(mfa_cred and mfa_cred.is_enabled),
        mfa_verified=actor.mfa_verified,
        roles=sorted(actor.role_slugs),
        permissions=sorted(actor.permissions),
        scopes=[ScopeItem(scope_type=st, scope_id=sid) for st, sid in actor.scopes],
    )


@router.post("/logout")
def logout(
    response: Response,
    actor: AuthenticatedActor = Depends(get_current_actor_allowing_pending_mfa),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    SessionService(db, settings=settings).revoke_session(
        actor.session_id, actor_id=actor.user.id, reason="user_logout"
    )
    _clear_auth_cookies(response)
    return {"message": "Signed out successfully."}


@router.post("/logout-all")
def logout_all(
    response: Response,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    count = SessionService(db, settings=settings).revoke_all_for_user(
        actor.user.id, actor_id=actor.user.id, reason="logout_all_devices"
    )
    _clear_auth_cookies(response)
    return {"message": "All sessions have been revoked.", "revoked_count": count}


@router.get("/sessions", response_model=list[SessionItemResponse])
def list_my_sessions(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> list[SessionItemResponse]:
    sessions = SessionService(db, settings=settings).repo.list_active_for_user(actor.user.id)
    return [
        SessionItemResponse(
            id=s.id,
            device_info=s.device_info,
            ip_address=s.ip_address,
            mfa_verified=s.mfa_verified,
            is_current=s.id == actor.session_id,
            created_at=s.created_at,
            last_active_at=s.last_active_at,
            expires_at=s.expires_at,
        )
        for s in sessions
    ]


@router.delete("/sessions/{session_id}")
def revoke_my_session(
    session_id: UUID,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    SessionService(db, settings=settings).revoke_session(
        session_id, actor_id=actor.user.id, reason="user_revoked_device"
    )
    return {"message": "Session revoked."}


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    return AuthService(db, settings=settings).request_password_reset(
        identifier=payload.identifier,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    AuthService(db, settings=settings).reset_password(
        raw_token=payload.token,
        new_password=payload.new_password,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "Password has been reset successfully."}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_recent_auth),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    AuthService(db, settings=settings).change_password(
        user=actor.user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        current_session_id=actor.session_id,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "Password changed successfully."}


@router.post("/mfa/setup", response_model=MFASetupResponse)
def mfa_setup(
    request: Request,
    actor: AuthenticatedActor = Depends(get_current_actor_allowing_pending_mfa),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MFASetupResponse:
    data = MFAService(db, settings=settings).setup_totp(
        actor.user,
        ip_address=request.client.host if request.client else None,
        mfa_verified=actor.mfa_verified,
    )
    return MFASetupResponse(**data)


@router.post("/mfa/activate", response_model=MFAActivateResponse)
def mfa_activate(
    payload: MFACodeRequest,
    request: Request,
    response: Response,
    actor: AuthenticatedActor = Depends(get_current_actor_allowing_pending_mfa),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MFAActivateResponse:
    recovery_codes = MFAService(db, settings=settings).activate_totp(
        actor.user,
        payload.code,
        ip_address=request.client.host if request.client else None,
        mfa_verified=actor.mfa_verified,
    )
    # Upgrade current session after enrollment activation
    session = SessionService(db, settings=settings).repo.get_by_id(actor.session_id)
    if session is not None:
        from app.core.security import create_access_token
        from app.utils.datetime import utc_now

        session.mfa_verified = True
        session.last_mfa_at = utc_now()
        db.flush()
        new_access = create_access_token(
            user_id=actor.user.id,
            session_id=session.id,
            mfa_verified=True,
            settings=settings,
        )
        response.set_cookie(
            key=ACCESS_COOKIE_NAME,
            value=new_access,
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite=settings.COOKIE_SAMESITE,
            max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            path="/",
        )
    return MFAActivateResponse(
        recovery_codes=recovery_codes,
        message="MFA enabled. Store these recovery codes securely; they will not be shown again.",
    )


@router.post("/mfa/verify")
def mfa_verify(
    payload: MFACodeRequest,
    request: Request,
    response: Response,
    actor: AuthenticatedActor = Depends(get_current_actor_allowing_pending_mfa),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    session = SessionService(db, settings=settings).repo.get_by_id(actor.session_id)
    if session is None:
        raise UnauthorizedException(message="Session not found.")
    new_access = AuthService(db, settings=settings).complete_mfa_challenge(
        user=actor.user,
        session=session,
        code=payload.code,
        ip_address=request.client.host if request.client else None,
    )
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=new_access,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    return {"message": "MFA verification successful.", "access_token": new_access}


@router.post("/mfa/disable")
def mfa_disable(
    request: Request,
    actor: AuthenticatedActor = Depends(require_recent_auth),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    MFAService(db, settings=settings).disable_mfa(
        actor.user,
        ip_address=request.client.host if request.client else None,
        is_super_admin=actor.is_super_admin,
    )
    return {"message": "MFA has been disabled."}


@router.post("/invitations/accept", status_code=status.HTTP_201_CREATED)
def accept_invitation(
    payload: AcceptInvitationRequest,
    request: Request,
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    user = AuthService(db, settings=settings).accept_invitation(
        raw_token=payload.token,
        password=payload.password,
        preferred_language=payload.preferred_language,
        ip_address=request.client.host if request.client else None,
    )
    return {
        "message": "Invitation accepted. You may now sign in.",
        "user_id": str(user.id),
    }
