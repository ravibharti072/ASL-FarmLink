"""Authentication, session rotation, password reset, and MFA tests."""

from datetime import timedelta

import pyotp
import pytest
from app.cli import bootstrap_super_admin
from app.core.config import Settings
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password, hash_secret_token
from app.models.audit import SecurityEvent
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.session import PasswordResetToken
from app.repositories.rbac_repo import RoleRepository
from app.utils.datetime import utc_now
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_rate_limits() -> None:
    clear_local_rate_limits()


def _create_staff_user(
    db: Session,
    *,
    email: str = "staff@aslfarmlink.local",
    password: str = "StrongStaff#2026",
    status: str = AccountStatus.ACTIVE.value,
    role_slug: str = UserRole.OPERATIONS_MANAGER.value,
) -> User:
    sync_rbac_registry(db)
    user = User(
        full_name="Staff Tester",
        email=email,
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=status,
        email_verified=True,
        password_hash=hash_password(password),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id))
    role = RoleRepository(db).get_by_slug(role_slug)
    assert role is not None
    RoleRepository(db).replace_user_roles(user.id, [role.id], assigned_by=None)
    db.commit()
    return user


def test_super_admin_bootstrap_and_mandatory_mfa(
    client: TestClient, db_session: Session
) -> None:
    sa = bootstrap_super_admin(
        db_session,
        full_name="Root Admin",
        email="root@aslfarmlink.local",
        mobile_number="+919999900001",
        password="SuperStrong#Password2026",
    )
    db_session.commit()
    assert sa.is_mfa_enforced is True

    # Cannot bootstrap a second Super Admin
    with pytest.raises(RuntimeError, match="already exists"):
        bootstrap_super_admin(
            db_session,
            full_name="Second Admin",
            email="root2@aslfarmlink.local",
            mobile_number=None,
            password="SuperStrong#Password2026",
        )

    # Login succeeds but MFA enrollment is required before accessing protected endpoints
    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "root@aslfarmlink.local", "password": "SuperStrong#Password2026"},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    assert body["mfa_required"] is True
    assert body["mfa_enrollment_required"] is True
    csrf = body["csrf_token"]

    # Protected endpoint blocked until MFA is completed
    blocked = client.get("/api/v1/users")
    assert blocked.status_code == 403

    # Setup & activate TOTP
    setup_res = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf})
    assert setup_res.status_code == 200
    secret = setup_res.json()["secret"]
    code = pyotp.TOTP(secret).now()

    act_res = client.post(
        "/api/v1/auth/mfa/activate",
        json={"code": code},
        headers={"X-CSRF-Token": csrf},
    )
    assert act_res.status_code == 200
    recovery_codes = act_res.json()["recovery_codes"]
    assert len(recovery_codes) == 10

    # Now protected endpoint succeeds
    allowed = client.get("/api/v1/users")
    assert allowed.status_code == 200

    # Test TOTP replay protection & recovery code single-use on a fresh login
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    login2 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "root@aslfarmlink.local", "password": "SuperStrong#Password2026"},
    ).json()
    csrf2 = login2["csrf_token"]

    # Replaying the exact same timestep code must fail
    replay_res = client.post(
        "/api/v1/auth/mfa/verify",
        json={"code": code},
        headers={"X-CSRF-Token": csrf2},
    )
    assert replay_res.status_code == 401

    # Single-use recovery code succeeds once and fails on reuse
    rc = recovery_codes[0]
    rc_ok = client.post(
        "/api/v1/auth/mfa/verify",
        json={"code": rc},
        headers={"X-CSRF-Token": csrf2},
    )
    assert rc_ok.status_code == 200

    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf2})
    login3 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "root@aslfarmlink.local", "password": "SuperStrong#Password2026"},
    ).json()
    rc_reuse = client.post(
        "/api/v1/auth/mfa/verify",
        json={"code": rc},
        headers={"X-CSRF-Token": login3["csrf_token"]},
    )
    assert rc_reuse.status_code == 401


def test_login_invalid_suspended_pending_and_logout_all(
    client: TestClient, db_session: Session
) -> None:
    _create_staff_user(db_session, email="active@aslfarmlink.local")
    _create_staff_user(
        db_session,
        email="suspended@aslfarmlink.local",
        status=AccountStatus.SUSPENDED.value,
    )
    _create_staff_user(
        db_session,
        email="pending@aslfarmlink.local",
        status=AccountStatus.PENDING_APPROVAL.value,
    )

    assert (
        client.post(
            "/api/v1/auth/login",
            json={"identifier": "active@aslfarmlink.local", "password": "WrongPassword1"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"identifier": "suspended@aslfarmlink.local", "password": "StrongStaff#2026"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"identifier": "pending@aslfarmlink.local", "password": "StrongStaff#2026"},
        ).status_code
        == 403
    )

    # Valid login + refresh rotation + reuse detection
    ok = client.post(
        "/api/v1/auth/login",
        json={"identifier": "active@aslfarmlink.local", "password": "StrongStaff#2026"},
    )
    assert ok.status_code == 200
    csrf = ok.json()["csrf_token"]
    old_refresh = client.cookies.get("asl_refresh_token")
    assert old_refresh

    refreshed = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf})
    assert refreshed.status_code == 200
    new_csrf = refreshed.json()["csrf_token"]

    # Replaying old refresh token must revoke the session and log a critical SecurityEvent
    client.cookies.delete("asl_refresh_token")
    reuse = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
        headers={"X-CSRF-Token": new_csrf},
    )
    assert reuse.status_code == 401
    assert client.get("/api/v1/auth/me").status_code == 401

    events = db_session.query(SecurityEvent).filter_by(
        event_type="refresh_token_reuse_detected"
    ).all()
    assert len(events) >= 1


def test_password_reset_revokes_sessions_and_prevents_replay(
    client: TestClient, db_session: Session, test_settings: Settings
) -> None:
    user = _create_staff_user(db_session, email="reset@aslfarmlink.local")
    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "reset@aslfarmlink.local", "password": "StrongStaff#2026"},
    )
    assert login_res.status_code == 200

    # Generic response prevents enumeration even for unknown identifiers
    fp_unknown = client.post(
        "/api/v1/auth/forgot-password", json={"identifier": "nobody@example.com"}
    )
    assert fp_unknown.status_code == 200

    # In production without NOTIFICATIONS_ENABLED, fail closed (503) before user lookup
    prod_settings = test_settings.model_copy(
        update={
            "APP_ENV": "production",
            "SECRET_KEY": "p" * 40,
            "MFA_ENCRYPTION_KEY": "M" * 44,
            "COOKIE_SECURE": True,
            "NOTIFICATIONS_ENABLED": False,
        }
    )
    from app.services.auth_service import AuthService

    with pytest.raises(Exception) as exc_info:
        AuthService(db_session, settings=prod_settings).request_password_reset(
            identifier="reset@aslfarmlink.local"
        )
    assert getattr(exc_info.value, "status_code", None) == 503

    # Weak password rejected
    raw_token = "reset-token-1234567890-abcdef"
    db_session.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=hash_secret_token(raw_token, settings=test_settings),
            expires_at=utc_now() + timedelta(minutes=15),
        )
    )
    db_session.commit()

    # Weak password rejected (both Pydantic min_length=422 and common-password=400)
    too_short = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "short"},
    )
    assert too_short.status_code == 422

    weak = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "password123"},
    )
    assert weak.status_code == 400

    # Valid reset succeeds and revokes existing session
    ok = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "NewStrong#Password2026"},
    )
    assert ok.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # Token replay fails
    replay = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "AnotherStrong#Pass2026"},
    )
    assert replay.status_code == 400
