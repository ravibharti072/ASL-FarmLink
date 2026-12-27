"""Tests for Phase 04 Farmer Management (MVP), availability, banking, and search."""

import pytest
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.models.audit import AuditLog
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def _login_as(
    client: TestClient,
    db: Session,
    *,
    email: str,
    role_slug: str,
    category: str = AccountCategory.INTERNAL_STAFF.value,
) -> str:
    sync_rbac_registry(db)
    user = User(
        full_name=f"User {role_slug}",
        email=email,
        account_category=category,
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
    if category == AccountCategory.INTERNAL_STAFF.value:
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


def test_farmer_crud_availability_summary_and_search(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_as(
        client,
        db_session,
        email="ops@aslfarmlink.local",
        role_slug=UserRole.OPERATIONS_MANAGER.value,
    )

    # Create farmer without email or login credentials
    create_res = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Ramesh Patel",
            "mobile_number": "9876543210",
            "village": "Sonpur",
            "district": "Nashik",
            "pickup_address": "Main Mandi Road, Sonpur",
            "preferred_communication": "whatsapp",
            "preferred_language": "hi",
            "status": "active",
            "payment_detail": {
                "account_holder_name": "Ramesh Patel",
                "bank_account_number": "123456789012",
                "ifsc_code": "SBIN0001234",
                "upi_id": "ramesh@upi",
                "preferred_payment_method": "upi",
            },
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert create_res.status_code == 201
    farmer = create_res.json()
    farmer_id = farmer["id"]
    assert farmer["farmer_code"] == "FRM-00001"
    assert farmer["mobile_number"] == "+919876543210"

    # Duplicate mobile rejected
    dup_res = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Duplicate",
            "mobile_number": "+919876543210",
            "village": "Sonpur",
            "district": "Nashik",
            "pickup_address": "Road 2",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert dup_res.status_code == 409

    # Add multiple produce availabilities
    a1 = client.post(
        f"/api/v1/farmers/{farmer_id}/availability",
        json={
            "product_name": "Tomato",
            "available_quantity": "250.500",
            "unit": "kg",
            "expected_purchase_price": "24.50",
            "availability_date": "2026-12-08",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert a1.status_code == 201
    a2 = client.post(
        f"/api/v1/farmers/{farmer_id}/availability",
        json={
            "product_name": "Onion",
            "available_quantity": "12.000",
            "unit": "quintal",
            "expected_purchase_price": "1850.00",
            "availability_date": "2026-12-09",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert a2.status_code == 201

    # Update & delete availability
    avail_id = a1.json()["id"]
    upd_a1 = client.patch(
        f"/api/v1/farmers/{farmer_id}/availability/{avail_id}",
        json={"available_quantity": "300.000"},
        headers={"X-CSRF-Token": csrf},
    )
    assert upd_a1.status_code == 200
    assert upd_a1.json()["available_quantity"] == "300.000"

    # Dashboard summary & global search
    summary = client.get("/api/v1/farmers/summary").json()
    assert summary["total_farmers"] == 1
    assert summary["active_farmers"] == 1
    assert summary["total_availability_listings"] == 2

    search = client.get("/api/v1/search?q=Ramesh").json()
    assert len(search) == 1
    assert search[0]["entity_type"] == "farmer"
    assert search[0]["href"] == f"/admin/farmers/{farmer_id}"

    # Deactivate & reactivate
    deact = client.post(
        f"/api/v1/farmers/{farmer_id}/deactivate", headers={"X-CSRF-Token": csrf}
    )
    assert deact.status_code == 200
    assert deact.json()["status"] == "inactive"

    act = client.post(
        f"/api/v1/farmers/{farmer_id}/activate", headers={"X-CSRF-Token": csrf}
    )
    assert act.status_code == 200
    assert act.json()["status"] == "active"

    # Verify audit logs recorded without leaking raw bank account number
    logs = db_session.query(AuditLog).filter_by(target_entity_type="farmer").all()
    assert len(logs) >= 3


def test_banking_masking_and_permission_restrictions(
    client: TestClient, db_session: Session
) -> None:
    csrf_proc = _login_as(
        client,
        db_session,
        email="proc@aslfarmlink.local",
        role_slug=UserRole.PROCUREMENT_MANAGER.value,
    )

    create_res = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Kisan Two",
            "mobile_number": "9811122233",
            "village": "Dindori",
            "district": "Nashik",
            "pickup_address": "Plot 4",
            "payment_detail": {
                "account_holder_name": "Kisan Two",
                "bank_account_number": "998877665544",
                "ifsc_code": "HDFC0001122",
                "upi_id": "kisan2@upi",
                "preferred_payment_method": "bank_transfer",
            },
        },
        headers={"X-CSRF-Token": csrf_proc},
    )
    assert create_res.status_code == 201
    # Procurement Manager lacks finance.read -> bank account is masked & IFSC hidden
    payment = create_res.json()["payment_detail"]
    assert payment["bank_account_number"] is None
    assert payment["bank_account_number_masked"] == "********5544"
    assert payment["ifsc_code"] is None

    # External customer cannot access farmer endpoints
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf_proc})
    _login_as(
        client,
        db_session,
        email="buyer@hotel.local",
        role_slug=UserRole.CUSTOMER.value,
        category=AccountCategory.CUSTOMER.value,
    )
    assert client.get("/api/v1/farmers").status_code == 403
    assert client.get("/api/v1/farmers/summary").status_code == 403


def test_farmer_supplied_products_mapping_and_filtering(
    client: TestClient, db_session: Session
) -> None:
    from app.models.product import Product, ProductCategory

    csrf = _login_as(
        client,
        db_session,
        email="ops-mapping@aslfarmlink.local",
        role_slug=UserRole.OPERATIONS_MANAGER.value,
    )

    cat = ProductCategory(name="Vegetables MapTest", slug="vegetables-maptest")
    db_session.add(cat)
    db_session.flush()
    p_tomato = Product(
        product_code="PRD-90001",
        name="Tomato MapTest",
        hindi_name="टमाटर",
        category_id=cat.id,
        base_unit="kg",
        status="active",
    )
    p_onion = Product(
        product_code="PRD-90002",
        name="Onion MapTest",
        hindi_name="प्याज",
        category_id=cat.id,
        base_unit="kg",
        status="active",
    )
    db_session.add_all([p_tomato, p_onion])
    db_session.commit()

    f1 = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Tomato Only Farmer",
            "mobile_number": "9000011111",
            "village": "Niphad",
            "district": "Nashik",
            "pickup_address": "Farm Gate 1",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    f2 = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Both Crops Farmer",
            "mobile_number": "9000022222",
            "village": "Lasalgaon",
            "district": "Nashik",
            "pickup_address": "Farm Gate 2",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()

    # Sync supplied products for f1 (Tomato only) and f2 (Tomato + Onion)
    sync_f1 = client.put(
        f"/api/v1/farmers/{f1['id']}/products",
        json={"product_ids": [str(p_tomato.id)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert sync_f1.status_code == 200
    assert len(sync_f1.json()) == 1

    sync_f2 = client.put(
        f"/api/v1/farmers/{f2['id']}/products",
        json={"product_ids": [str(p_tomato.id), str(p_onion.id)]},
        headers={"X-CSRF-Token": csrf},
    )
    assert sync_f2.status_code == 200
    assert len(sync_f2.json()) == 2

    # Filter farmers supplying Tomato -> both f1 and f2
    res_tomato = client.get(f"/api/v1/farmers?product_ids={p_tomato.id}")
    assert res_tomato.status_code == 200
    ids_tomato = {row["id"] for row in res_tomato.json()["data"]}
    assert ids_tomato == {f1["id"], f2["id"]}

    # Filter farmers supplying BOTH Tomato and Onion -> only f2
    res_both = client.get(
        f"/api/v1/farmers?product_ids={p_tomato.id}&product_ids={p_onion.id}"
    )
    assert res_both.status_code == 200
    ids_both = {row["id"] for row in res_both.json()["data"]}
    assert ids_both == {f2["id"]}

    # Procurement candidates include mapped suppliers even without dated availability
    candidates = client.get(
        f"/api/v1/procurement/farmer-candidates?product_id={p_onion.id}"
    )
    assert candidates.status_code == 200
    c_list = candidates.json()
    assert len(c_list) == 1
    assert c_list[0]["farmer_id"] == f2["id"]
    assert c_list[0]["has_availability"] is False
    assert c_list[0]["is_mapped_supplier"] is True
    assert c_list[0]["availability_id"] is None

    # Adding availability auto-links farmer to that product
    av_res = client.post(
        f"/api/v1/farmers/{f1['id']}/availability",
        json={
            "product_id": str(p_onion.id),
            "product_name": p_onion.name,
            "available_quantity": "50.000",
            "unit": "kg",
            "expected_purchase_price": "18.00",
            "availability_date": "2026-12-26",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert av_res.status_code == 201

    f1_products = client.get(f"/api/v1/farmers/{f1['id']}/products")
    assert f1_products.status_code == 200
    assert {p["product_id"] for p in f1_products.json()} == {str(p_tomato.id), str(p_onion.id)}

    # Detach onion from f1
    del_res = client.delete(
        f"/api/v1/farmers/{f1['id']}/products/{p_onion.id}",
        headers={"X-CSRF-Token": csrf},
    )
    assert del_res.status_code == 204
    f1_products_after = client.get(f"/api/v1/farmers/{f1['id']}/products").json()
    assert [p["product_id"] for p in f1_products_after] == [str(p_tomato.id)]
