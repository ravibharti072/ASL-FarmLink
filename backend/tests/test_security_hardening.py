"""Regression tests for critical & high security fixes."""

import pyotp
import pytest
from app.cli import bootstrap_super_admin
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.integrations.whatsapp import MetaWhatsAppClient
from app.models.audit import SecurityEvent
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import Role, ScopeType
from app.repositories.rbac_repo import PermissionRepository, RoleRepository, ScopeRepository
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def test_whatsapp_webhook_signature_fails_closed_when_secret_missing() -> None:
    assert (
        MetaWhatsAppClient.verify_webhook_signature(b'{"entry":[]}', "sha256=anything", "")
        is False
    )
    assert MetaWhatsAppClient.verify_webhook_signature(b'{"entry":[]}', None, "secret") is False


def test_mfa_re_enrollment_blocked_when_already_enabled_without_mfa(
    client: TestClient, db_session: Session
) -> None:
    bootstrap_super_admin(
        db_session,
        full_name="Root Admin",
        email="root.mfa@aslfarmlink.local",
        mobile_number=None,
        password="SuperStrong#Password2026",
    )
    db_session.commit()

    # Enroll MFA
    login1 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "root.mfa@aslfarmlink.local", "password": "SuperStrong#Password2026"},
    ).json()
    csrf1 = login1["csrf_token"]
    secret = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf1}).json()[
        "secret"
    ]
    act = client.post(
        "/api/v1/auth/mfa/activate",
        json={"code": pyotp.TOTP(secret).now()},
        headers={"X-CSRF-Token": csrf1},
    )
    assert act.status_code == 200
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf1})

    # Fresh password-only login (pending MFA) MUST NOT be able to overwrite existing MFA secret
    login2 = client.post(
        "/api/v1/auth/login",
        json={"identifier": "root.mfa@aslfarmlink.local", "password": "SuperStrong#Password2026"},
    ).json()
    csrf2 = login2["csrf_token"]
    overwrite = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf2})
    assert overwrite.status_code == 403


def test_external_roles_cannot_read_platform_finance_procurement_or_dashboard_kpis(
    client: TestClient, db_session: Session
) -> None:
    sync_rbac_registry(db_session)
    role_repo = RoleRepository(db_session)

    # Farmer account
    farmer_user = User(
        full_name="Farmer Ext",
        mobile_number="+919800000001",
        account_category=AccountCategory.FARMER.value,
        status=AccountStatus.ACTIVE.value,
        mobile_verified=True,
        password_hash=hash_password("FarmerPass#2026"),
    )
    db_session.add(farmer_user)
    db_session.flush()
    db_session.add(UserProfile(user_id=farmer_user.id))
    f_role = role_repo.get_by_slug(UserRole.FARMER.value)
    assert f_role is not None
    role_repo.replace_user_roles(farmer_user.id, [f_role.id], assigned_by=None)
    db_session.commit()

    f_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "+919800000001", "password": "FarmerPass#2026"},
    )
    assert f_login.status_code == 200

    assert client.get("/api/v1/finance/summary").status_code == 403
    assert client.get("/api/v1/finance/invoices").status_code == 403
    assert client.get("/api/v1/finance/payouts").status_code == 403
    assert client.get("/api/v1/procurement/demand").status_code == 403
    assert client.get("/api/v1/procurement/purchase-orders").status_code == 403

    dash = client.get("/api/v1/dashboard/summary")
    assert dash.status_code == 200
    assert dash.json()["kpis"]["procurement_cost_inr"] is None
    assert dash.json()["kpis"]["today_sales_inr"] is None

    # Security event for unauthorized attempt is persisted (not rolled back)
    assert client.get("/api/v1/users").status_code == 403
    events = (
        db_session.query(SecurityEvent)
        .filter_by(user_id=farmer_user.id, event_type="unauthorized_permission_attempt")
        .all()
    )
    assert len(events) >= 1


def test_invitation_and_scope_privilege_escalation_blocked(
    client: TestClient, db_session: Session
) -> None:
    sync_rbac_registry(db_session)
    role_repo = RoleRepository(db_session)
    perms = PermissionRepository(db_session).get_by_codes(
        ["users.read", "users.create", "users.update"]
    )
    limited_role = Role(
        name="HR Inviter",
        slug="hr_inviter_test",
        category="internal_staff",
        is_system=False,
        is_active=True,
    )
    role_repo.create(limited_role)
    role_repo.replace_role_permissions(limited_role.id, [p.id for p in perms])

    inviter = User(
        full_name="HR Inviter",
        email="hr@aslfarmlink.local",
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("HrStrong#2026"),
    )
    db_session.add(inviter)
    db_session.flush()
    db_session.add(UserProfile(user_id=inviter.id))
    role_repo.replace_user_roles(inviter.id, [limited_role.id], assigned_by=None)
    ScopeRepository(db_session).replace_user_scopes(
        inviter.id, [(ScopeType.WAREHOUSE.value, "wh-1")], created_by=None
    )
    db_session.commit()

    csrf = client.post(
        "/api/v1/auth/login",
        json={"identifier": "hr@aslfarmlink.local", "password": "HrStrong#2026"},
    ).json()["csrf_token"]

    acct_role = role_repo.get_by_slug(UserRole.ACCOUNTANT.value)
    assert acct_role is not None

    # Cannot invite a role containing finance.manage which inviter lacks
    esc_inv = client.post(
        "/api/v1/users/invitations",
        headers={"X-CSRF-Token": csrf},
        json={
            "full_name": "Sneaky Acct",
            "email": "sneaky@aslfarmlink.local",
            "account_category": "internal_staff",
            "role_ids": [str(acct_role.id)],
            "scopes": [{"scope_type": "warehouse", "scope_id": "wh-1"}],
        },
    )
    assert esc_inv.status_code == 403

    # Cannot grant company:* scope when inviter only has warehouse:wh-1
    esc_scope = client.put(
        f"/api/v1/users/{inviter.id}/scopes",
        headers={"X-CSRF-Token": csrf},
        json={"scopes": [{"scope_type": "company", "scope_id": "*"}]},
    )
    assert esc_scope.status_code == 403


def test_authorization_service_get_scoped_customer_ids() -> None:
    from uuid import uuid4

    cid = uuid4()
    user = User(
        full_name="Scoped Buyer",
        account_category=AccountCategory.CUSTOMER.value,
        status=AccountStatus.ACTIVE.value,
    )
    actor = AuthenticatedActor(
        user=user,
        session_id=uuid4(),
        mfa_verified=True,
        role_slugs=frozenset({UserRole.CUSTOMER.value}),
        permissions=frozenset({"orders.read"}),
        scopes=((ScopeType.CUSTOMER_ORG.value, str(cid)), (ScopeType.CUSTOMER_ORG.value, "bad")),
    )
    assert AuthorizationPolicyService.get_scoped_customer_ids(actor) == {cid}


def test_pass2_regressions_and_guards(client: TestClient, db_session: Session) -> None:
    from app.core.exceptions import ForbiddenException
    from app.schemas.customer import CustomerAccountResetResponse
    from app.schemas.whatsapp import WhatsAppSendMessageRequest
    from app.services.role_service import RoleService
    from pydantic import ValidationError

    # 1. CustomerAccountResetResponse accepts reset_token=None (no prod 500)
    resp = CustomerAccountResetResponse(message="ok", reset_token=None)
    assert resp.reset_token is None

    # 2. Template message requires non-empty template_name
    with pytest.raises(ValidationError):
        WhatsAppSendMessageRequest(body="hi", message_type="template", template_name="")

    # 3. Non-ASCII signature returns False (never TypeError 500)
    assert (
        MetaWhatsAppClient.verify_webhook_signature(b"{}", "sha256=\u00e9\u00e0", "secret")
        is False
    )

    # 4. External roles cannot receive internal/admin permissions
    sync_rbac_registry(db_session)
    sa = bootstrap_super_admin(
        db_session,
        full_name="SA Role Check",
        email="sa.rolecheck@aslfarmlink.local",
        mobile_number=None,
        password="SuperStrong#Password2026",
    )
    sa_actor = AuthenticatedActor(
        user=sa,
        session_id=sa.id,
        mfa_verified=True,
        role_slugs=frozenset({UserRole.SUPER_ADMIN.value}),
        permissions=frozenset(),
        scopes=((ScopeType.COMPANY.value, "*"),),
    )
    with pytest.raises(ForbiddenException):
        RoleService(db_session).create_role(
            name="Evil External",
            slug="evil_external",
            description="test",
            category="external",
            permission_codes=["payments.approve"],
            actor=sa_actor,
        )

    # 5. Customer cannot access GET /orders/daily-summary
    cust_user = User(
        full_name="Buyer Summary",
        email="buyer.sum@aslfarmlink.local",
        account_category=AccountCategory.CUSTOMER.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("BuyerPass#2026"),
    )
    db_session.add(cust_user)
    db_session.flush()
    db_session.add(UserProfile(user_id=cust_user.id))
    c_role = RoleRepository(db_session).get_by_slug(UserRole.CUSTOMER.value)
    assert c_role is not None
    RoleRepository(db_session).replace_user_roles(cust_user.id, [c_role.id], assigned_by=None)
    db_session.commit()

    client.post(
        "/api/v1/auth/login",
        json={"identifier": "buyer.sum@aslfarmlink.local", "password": "BuyerPass#2026"},
    )
    assert client.get("/api/v1/orders/daily-summary").status_code == 403


def test_accountant_finance_options_and_scoped_staff_isolation(
    client: TestClient, db_session: Session
) -> None:
    from app.core.security import escape_like

    assert escape_like("100%_test\\x") == "100\\%\\_test\\\\x"

    sync_rbac_registry(db_session)
    role_repo = RoleRepository(db_session)
    acct_role = role_repo.get_by_slug(UserRole.ACCOUNTANT.value)
    assert acct_role is not None

    acct_user = User(
        full_name="Acct Tester",
        email="acct.opts@aslfarmlink.local",
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("AcctStrong#2026"),
    )
    db_session.add(acct_user)
    db_session.flush()
    db_session.add(UserProfile(user_id=acct_user.id))
    role_repo.replace_user_roles(acct_user.id, [acct_role.id], assigned_by=None)
    db_session.commit()

    client.post(
        "/api/v1/auth/login",
        json={"identifier": "acct.opts@aslfarmlink.local", "password": "AcctStrong#2026"},
    )
    assert client.get("/api/v1/finance/options/customers").status_code == 200
    assert client.get("/api/v1/finance/options/farmers").status_code == 200
    assert client.get("/api/v1/customers").status_code == 403
    assert client.get("/api/v1/farmers").status_code == 403


def test_p3_hardening_guards(test_settings) -> None:
    import jwt
    from app.core.security import decode_access_token, normalize_mobile, verify_password

    # Leading-zero 11-digit Indian mobile normalizes cleanly to +91
    assert normalize_mobile("09876543210") == "+919876543210"
    assert normalize_mobile("9876543210") == "+919876543210"

    # Malformed Argon2 hash returns False instead of crashing with 500
    assert verify_password("anything", "not-a-valid-argon2-hash") is False

    # Access token decoder rejects JWTs without type == "access"
    wrong_type_jwt = jwt.encode(
        {"sub": "123", "sid": "456", "type": "refresh"},
        test_settings.SECRET_KEY,
        algorithm="HS256",
    )
    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token(wrong_type_jwt, settings=test_settings)

