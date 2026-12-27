"""OTP generation, verification, throttling, replay, and production safety tests."""

from datetime import timedelta

import pytest
from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableException
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.session import OTPChallenge
from app.repositories.rbac_repo import RoleRepository
from app.services.otp_service import OTPDispatchResult, OTPService
from app.utils.datetime import utc_now
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.orm import Session


class _TestOTPProvider:
    provider_name = "test"
    sent_messages: list[tuple[str, str, str]] = []

    def send_otp(self, identifier: str, otp_code: str, purpose: str) -> OTPDispatchResult:
        self.sent_messages.append((identifier, otp_code, purpose))
        return OTPDispatchResult(delivered=True, provider="test", detail="Captured in test")


@pytest.fixture(autouse=True)
def _reset_state() -> None:
    clear_local_rate_limits()
    _TestOTPProvider.sent_messages.clear()


def _create_farmer(db: Session, mobile: str = "+919876543210") -> User:
    sync_rbac_registry(db)
    farmer = User(
        full_name="Ramesh Kisan",
        mobile_number=mobile,
        account_category=AccountCategory.FARMER.value,
        status=AccountStatus.ACTIVE.value,
        preferred_language="hi",
        mobile_verified=False,
    )
    db.add(farmer)
    db.flush()
    db.add(UserProfile(user_id=farmer.id))
    role = RoleRepository(db).get_by_slug(UserRole.FARMER.value)
    assert role is not None
    RoleRepository(db).replace_user_roles(farmer.id, [role.id], assigned_by=None)
    db.commit()
    return farmer


def test_settings_reject_mock_otp_provider() -> None:
    with pytest.raises(ValidationError):
        Settings(
            APP_ENV="production",
            APP_DEBUG=False,
            SECRET_KEY="a" * 64,
            MFA_ENCRYPTION_KEY="b" * 44,
            COOKIE_SECURE=True,
            OTP_PROVIDER="mock",  # type: ignore[arg-type]
        )


def test_disabled_otp_provider_fails_closed(db_session: Session) -> None:
    _create_farmer(db_session)
    settings = Settings(APP_ENV="test", OTP_PROVIDER="disabled", DATABASE_URL="sqlite:///:memory:")
    svc = OTPService(db_session, settings=settings)
    with pytest.raises(ServiceUnavailableException):
        svc.request_otp(identifier="+919876543210", purpose="login")
    # Non-existent identifier must also return 503 (no account enumeration oracle)
    with pytest.raises(ServiceUnavailableException):
        svc.request_otp(identifier="+919000000099", purpose="login")


def test_otp_login_cooldown_attempts_expiry_and_replay(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _create_farmer(db_session, "+919876543210")

    monkeypatch.setattr(
        "app.services.otp_service.resolve_otp_provider", lambda _settings: _TestOTPProvider()
    )
    monkeypatch.setattr(test_settings, "OTP_RESEND_COOLDOWN_SECONDS", 60)

    req = client.post(
        "/api/v1/auth/otp/request",
        json={"identifier": "+919876543210", "purpose": "login"},
    )
    assert req.status_code == 200
    assert len(_TestOTPProvider.sent_messages) == 1
    sent_code = _TestOTPProvider.sent_messages[0][1]

    # Resend within cooldown must fail (429)
    cooldown = client.post(
        "/api/v1/auth/otp/request",
        json={"identifier": "+919876543210", "purpose": "login"},
    )
    assert cooldown.status_code == 429

    # Wrong OTP increments attempts; after max_attempts (5), valid OTP also fails
    for _ in range(5):
        bad = client.post(
            "/api/v1/auth/otp/verify",
            json={"identifier": "+919876543210", "otp_code": "000000"},
        )
        assert bad.status_code == 400

    locked_otp = client.post(
        "/api/v1/auth/otp/verify",
        json={"identifier": "+919876543210", "otp_code": sent_code},
    )
    assert locked_otp.status_code == 400

    # Issue a fresh challenge bypassing cooldown by aging previous challenge
    prev = db_session.query(OTPChallenge).order_by(OTPChallenge.created_at.desc()).first()
    assert prev is not None
    prev.created_at = utc_now() - timedelta(minutes=2)
    db_session.commit()

    req2 = client.post(
        "/api/v1/auth/otp/request",
        json={"identifier": "+919876543210", "purpose": "login"},
    )
    assert req2.status_code == 200
    code2 = _TestOTPProvider.sent_messages[-1][1]

    # Valid verification logs farmer in and marks mobile_verified=True
    ok = client.post(
        "/api/v1/auth/otp/verify",
        json={"identifier": "+919876543210", "otp_code": code2},
    )
    assert ok.status_code == 200
    assert ok.json()["user"]["account_category"] == "farmer"
    assert ok.json()["user"]["mobile_verified"] is True

    # Replaying consumed OTP fails
    replay = client.post(
        "/api/v1/auth/otp/verify",
        json={"identifier": "+919876543210", "otp_code": code2},
    )
    assert replay.status_code == 400
