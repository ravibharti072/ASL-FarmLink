"""Tests for Phase 06 Product Catalogue (MVP), unit conversions, pricing, and farmer links."""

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


def test_categories_products_units_and_farmer_dependency_protection(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_as(
        client,
        db_session,
        email="ops.prod@aslfarmlink.local",
        role_slug=UserRole.OPERATIONS_MANAGER.value,
    )

    # Create a farmer availability BEFORE the product exists (tests retroactive linking)
    farmer = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Ramu Kisan",
            "mobile_number": "9876540001",
            "village": "Pimpalgaon",
            "district": "Nashik",
            "pickup_address": "Road 1",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()

    avail = client.post(
        f"/api/v1/farmers/{farmer['id']}/availability",
        json={
            "product_name": "Tamatar",
            "available_quantity": "100.000",
            "unit": "kg",
            "expected_purchase_price": "20.00",
            "availability_date": "2026-12-08",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    assert avail["product_id"] is None

    # Default 5 categories exist
    cats = client.get("/api/v1/product-categories").json()
    veg_cat = next(c for c in cats if c["name"] == "Vegetables")
    assert len(cats) >= 5

    # Create Tomato product with alternative name "Tamatar" and crate conversion
    # Operations Manager lacks products.manage -> grant Sales/Admin or test Super Admin;
    # let's grant products.manage via Super Admin or test with Sales Manager?
    # Note: in permissions.py, Sales Manager has products.read; let's check who has products.manage:
    # Super Admin has all permissions; create a custom role with products.manage.
    from app.models.rbac import Role
    from app.repositories.rbac_repo import PermissionRepository

    role_repo = RoleRepository(db_session)
    perms = PermissionRepository(db_session).get_by_codes(
        ["products.read", "products.manage", "pricing.read", "pricing.manage", "pricing.approve"]
    )
    cat_mgr = Role(
        name="Catalog Manager",
        slug="catalog_manager",
        category="internal_staff",
        is_system=False,
        is_active=True,
    )
    role_repo.create(cat_mgr)
    role_repo.replace_role_permissions(cat_mgr.id, [p.id for p in perms])
    db_session.commit()

    csrf_cat = _login_as(
        client,
        db_session,
        email="catalog@aslfarmlink.local",
        role_slug="catalog_manager",
    )

    p_res = client.post(
        "/api/v1/products",
        json={
            "name": "Tomato",
            "hindi_name": "टमाटर",
            "category_id": veg_cat["id"],
            "base_unit": "kg",
            "alternative_names": ["Tamatar", "Desi Tomato"],
            "crate_to_base_factor": "20.000",
        },
        headers={"X-CSRF-Token": csrf_cat},
    )
    assert p_res.status_code == 201
    prod = p_res.json()
    assert prod["product_code"] == "PRD-00001"

    # Duplicate product name rejected
    dup = client.post(
        "/api/v1/products",
        json={
            "name": "Tomato",
            "hindi_name": "टमाटर",
            "category_id": veg_cat["id"],
            "base_unit": "kg",
        },
        headers={"X-CSRF-Token": csrf_cat},
    )
    assert dup.status_code == 409

    # Unit conversion: 500 gram -> 0.500 kg; 2 crate -> 40.000 kg; piece -> kg rejected
    conv1 = client.post(
        "/api/v1/products/convert-unit",
        json={
            "product_id": prod["id"],
            "quantity": "500.000",
            "from_unit": "gram",
            "to_unit": "kg",
        },
        headers={"X-CSRF-Token": csrf_cat},
    )
    assert conv1.status_code == 200
    assert conv1.json()["converted_quantity"] == "0.500"

    conv2 = client.post(
        "/api/v1/products/convert-unit",
        json={
            "product_id": prod["id"],
            "quantity": "2.000",
            "from_unit": "crate",
            "to_unit": "kg",
        },
        headers={"X-CSRF-Token": csrf_cat},
    )
    assert conv2.status_code == 200
    assert conv2.json()["converted_quantity"] == "40.000"

    bad_conv = client.post(
        "/api/v1/products/convert-unit",
        json={
            "product_id": prod["id"],
            "quantity": "5.000",
            "from_unit": "piece",
            "to_unit": "kg",
        },
        headers={"X-CSRF-Token": csrf_cat},
    )
    assert bad_conv.status_code == 400

    # Pricing & price history
    pr1 = client.post(
        f"/api/v1/products/{prod['id']}/prices",
        json={
            "farmer_purchase_price": "22.00",
            "customer_selling_price": "30.00",
            "reference_mandi_price": "19.50",
            "effective_date": "2026-12-07",
        },
        headers={"X-CSRF-Token": csrf_cat},
    )
    assert pr1.status_code == 201
    assert pr1.json()["farmer_purchase_price"] == "22.00"
    assert pr1.json()["estimated_cost_per_unit"] == "22.00"
    assert pr1.json()["contribution_per_unit"] == "8.00"
    assert pr1.json()["contribution_margin_percent"] == "26.67"

    # CSV import
    csv_data = (
        "name,hindi_name,category,base_unit,alternative_names\n"
        "Potato,आलू,Vegetables,kg,Aloo|Batata\n"
        "Tomato,टमाटर,Vegetables,kg,Tamatar\n"
    )
    imp = client.post(
        "/api/v1/products/import-csv",
        json={"csv_content": csv_data},
        headers={"X-CSRF-Token": csrf_cat},
    )
    assert imp.status_code == 200
    assert imp.json()["created_count"] == 1
    assert imp.json()["skipped_count"] == 1

    # Deletion blocked because farmer availability "Tamatar" was retroactively linked
    del_res = client.delete(
        f"/api/v1/products/{prod['id']}", headers={"X-CSRF-Token": csrf_cat}
    )
    assert del_res.status_code == 409

    # Deactivation succeeds
    deact = client.post(
        f"/api/v1/products/{prod['id']}/deactivate", headers={"X-CSRF-Token": csrf_cat}
    )
    assert deact.status_code == 200
    assert deact.json()["status"] == "inactive"

    # External customer sees customer_selling_price, NEVER farmer_purchase_price
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf_cat})
    _login_as(
        client,
        db_session,
        email="buyer.prod@hotel.local",
        role_slug=UserRole.CUSTOMER.value,
        category=AccountCategory.CUSTOMER.value,
    )
    cust_prod = client.get(f"/api/v1/products/{prod['id']}").json()
    assert cust_prod["current_price"]["customer_selling_price"] == "30.00"
    assert cust_prod["current_price"]["farmer_purchase_price"] is None
    assert cust_prod["current_price"]["reference_mandi_price"] is None
