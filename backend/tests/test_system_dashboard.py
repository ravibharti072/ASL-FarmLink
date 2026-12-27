"""Tests for Phase 03 Dashboard summary, internal notifications, and company settings."""

import pyotp
import pytest
from app.cli import bootstrap_super_admin
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.repositories.rbac_repo import RoleRepository
from app.services.system_service import NotificationService
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def _login_super_admin(client: TestClient, db: Session) -> tuple[User, str]:
    sa = bootstrap_super_admin(
        db,
        full_name="Root Admin",
        email="root.p3@aslfarmlink.local",
        mobile_number=None,
        password="SuperStrong#Password2026",
    )
    db.commit()
    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "root.p3@aslfarmlink.local", "password": "SuperStrong#Password2026"},
    ).json()
    csrf = res["csrf_token"]
    secret = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf}).json()[
        "secret"
    ]
    client.post(
        "/api/v1/auth/mfa/activate",
        json={"code": pyotp.TOTP(secret).now()},
        headers={"X-CSRF-Token": csrf},
    )
    return sa, csrf


def test_dashboard_notifications_and_company_settings(
    client: TestClient, db_session: Session
) -> None:
    sa, csrf = _login_super_admin(client, db_session)

    # Create a farmer so dashboard reflects real active_farmers=1
    f_res = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Suresh Patel",
            "mobile_number": "9822233344",
            "village": "Niphad",
            "district": "Nashik",
            "pickup_address": "Mandi Gate",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert f_res.status_code == 201

    dash = client.get("/api/v1/dashboard/summary")
    assert dash.status_code == 200
    body = dash.json()
    assert body["kpis"]["active_farmers"] == 1
    assert body["kpis"]["today_orders"] == 0
    assert body["today_orders_summary_available"] is True

    # Notifications lifecycle
    notif = NotificationService(db_session).create_notification(
        user_id=sa.id,
        title="Farmer Onboarded",
        message="Suresh Patel registered.",
        category="farmer",
        link_href="/admin/farmers",
    )
    db_session.commit()

    n_list = client.get("/api/v1/notifications").json()
    assert n_list["unread_count"] == 1
    assert n_list["items"][0]["title"] == "Farmer Onboarded"

    mark = client.post(
        f"/api/v1/notifications/{notif.id}/read", headers={"X-CSRF-Token": csrf}
    )
    assert mark.status_code == 200
    assert client.get("/api/v1/notifications").json()["unread_count"] == 0

    # Company settings read & update
    cs_get = client.get("/api/v1/settings/company")
    assert cs_get.status_code == 200
    assert cs_get.json()["currency"] == "INR"
    assert cs_get.json()["timezone"] == "Asia/Kolkata"

    cs_upd = client.put(
        "/api/v1/settings/company",
        json={
            "company_name": "Aerostate Lab Pvt Ltd",
            "contact_number": "+919876543210",
            "email": "hello@aerostatelab.com",
            "business_address": "Pune, Maharashtra",
            "currency": "INR",
            "timezone": "Asia/Kolkata",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert cs_upd.status_code == 200
    assert cs_upd.json()["company_name"] == "Aerostate Lab Pvt Ltd"

    # Non-admin without settings.manage cannot update company settings
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    sync_rbac_registry(db_session)
    ops = User(
        full_name="Ops",
        email="ops.p3@aslfarmlink.local",
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("OpsStrong#2026"),
    )
    db_session.add(ops)
    db_session.flush()
    db_session.add(UserProfile(user_id=ops.id))
    ops_role = RoleRepository(db_session).get_by_slug(UserRole.OPERATIONS_MANAGER.value)
    assert ops_role is not None
    RoleRepository(db_session).replace_user_roles(ops.id, [ops_role.id], assigned_by=None)
    db_session.commit()

    ops_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "ops.p3@aslfarmlink.local", "password": "OpsStrong#2026"},
    ).json()
    denied = client.put(
        "/api/v1/settings/company",
        json={"company_name": "Hacked", "currency": "INR", "timezone": "Asia/Kolkata"},
        headers={"X-CSRF-Token": ops_login["csrf_token"]},
    )
    assert denied.status_code == 403
