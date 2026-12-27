"""Tests for Phase 05 Customer Management (MVP), CSV import, duplicates, and portal access."""

import pytest
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def _login_staff(client: TestClient, db: Session, email: str, role_slug: str) -> str:
    sync_rbac_registry(db)
    user = User(
        full_name="Staff User",
        email=email,
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("StaffStrong#2026"),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id))
    role = RoleRepository(db).get_by_slug(role_slug)
    assert role is not None
    RoleRepository(db).replace_user_roles(user.id, [role.id], assigned_by=None)
    ScopeRepository(db).replace_user_scopes(
        user.id, [(ScopeType.COMPANY.value, "*")], created_by=None
    )
    db.commit()

    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": "StaffStrong#2026"},
    )
    assert res.status_code == 200
    return str(res.json()["csrf_token"])


def test_customer_crud_duplicates_csv_and_dashboard(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_staff(
        client, db_session, "sales@aslfarmlink.local", UserRole.SALES_MANAGER.value
    )

    # Create customer without portal login
    c1 = client.post(
        "/api/v1/customers",
        json={
            "business_name": "Spice Garden Hotel",
            "contact_person_name": "Ankit Verma",
            "mobile_number": "9876500001",
            "customer_type": "hotel",
            "delivery_address": "MG Road, Pune",
            "gstin": "27ABCDE1234F1Z5",
            "preferred_ordering_method": "whatsapp",
            "preferred_payment_method": "bank_transfer",
            "payment_terms": "credit",
            "credit_limit": "50000.00",
            "payment_due_days": 15,
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert c1.status_code == 201
    c1_data = c1.json()
    assert c1_data["customer_code"] == "CUS-00001"
    assert c1_data["credit_limit"] == "50000.00"

    # Duplicate check endpoint detects potential duplicate
    dups = client.get("/api/v1/customers/duplicates?mobile_number=9876500001").json()
    assert len(dups) == 1
    assert dups[0]["match_reason"] == "Same mobile number"

    # CSV import: 1 valid row, 1 duplicate mobile, 1 invalid row
    csv_payload = (
        "business_name,contact_person_name,mobile_number,customer_type,"
        "delivery_address,preferred_ordering_method,payment_terms\n"
        "Daily Veg Mart,Meena,9876500002,vegetable_seller,Market Yard,phone_call,daily\n"
        "Dup Hotel,Ankit,9876500001,hotel,Road 2,whatsapp,immediate\n"
        "Bad Row,X,123,restaurant,Addr,whatsapp,immediate\n"
    )
    imp = client.post(
        "/api/v1/customers/import-csv",
        json={"csv_content": csv_payload},
        headers={"X-CSRF-Token": csrf},
    )
    assert imp.status_code == 200
    imp_data = imp.json()
    assert imp_data["created_count"] == 1
    assert imp_data["skipped_count"] == 2
    assert len(imp_data["errors"]) == 2

    # Dashboard & global search reflect active customers
    dash = client.get("/api/v1/dashboard/summary").json()
    assert dash["kpis"]["active_customers"] == 2

    search = client.get("/api/v1/search?q=Spice").json()
    assert any(h["entity_type"] == "customer" for h in search)


def test_customer_portal_account_and_cross_customer_isolation(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_staff(
        client, db_session, "ops.cust@aslfarmlink.local", UserRole.OPERATIONS_MANAGER.value
    )

    c_a = client.post(
        "/api/v1/customers",
        json={
            "business_name": "Cafe Alpha",
            "contact_person_name": "Alpha Owner",
            "mobile_number": "9876511111",
            "customer_type": "cafe",
            "delivery_address": "Street 1",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()

    c_b = client.post(
        "/api/v1/customers",
        json={
            "business_name": "Cafe Beta",
            "contact_person_name": "Beta Owner",
            "mobile_number": "9876522222",
            "customer_type": "cafe",
            "delivery_address": "Street 2",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()

    # Provision optional portal login for Cafe Alpha
    prov = client.post(
        f"/api/v1/customers/{c_a['id']}/account",
        json={"password": "AlphaPortal#2026", "preferred_language": "en"},
        headers={"X-CSRF-Token": csrf},
    )
    assert prov.status_code == 200
    assert prov.json()["linked_user_id"] is not None

    # Initiate password reset token (non-prod returns token for test/manual flow)
    rst = client.post(
        f"/api/v1/customers/{c_a['id']}/account/reset-password",
        headers={"X-CSRF-Token": csrf},
    )
    assert rst.status_code == 200
    assert rst.json()["reset_token"]

    # In production, non-super-admin must NEVER receive plaintext reset_token
    from app.core.config import get_settings

    test_app = client.app
    prev_override = test_app.dependency_overrides.get(get_settings)
    base_settings = prev_override() if prev_override else get_settings()
    prod_settings = base_settings.model_copy(
        update={
            "APP_ENV": "production",
            "MFA_ENCRYPTION_KEY": "M" * 44,
            "COOKIE_SECURE": True,
            "NOTIFICATIONS_ENABLED": False,
        }
    )
    test_app.dependency_overrides[get_settings] = lambda: prod_settings
    try:
        rst_prod = client.post(
            f"/api/v1/customers/{c_a['id']}/account/reset-password",
            headers={"X-CSRF-Token": csrf},
        )
        assert rst_prod.status_code == 200
        assert rst_prod.json()["reset_token"] is None
    finally:
        if prev_override is not None:
            test_app.dependency_overrides[get_settings] = prev_override
        else:
            test_app.dependency_overrides.pop(get_settings, None)

    # Sign out staff, sign in as Cafe Alpha customer
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    cust_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "+919876511111", "password": "AlphaPortal#2026"},
    )
    assert cust_login.status_code == 200

    # Customer A can access own record, blocked from Customer B and customer list
    assert client.get(f"/api/v1/customers/{c_a['id']}").status_code == 200
    assert client.get(f"/api/v1/customers/{c_b['id']}").status_code == 403
    assert client.get("/api/v1/customers").status_code == 403
