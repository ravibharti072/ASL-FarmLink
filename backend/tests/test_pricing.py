"""Tests for Phase 07 & 08 Market Price Management and Pricing Engine (MVP)."""

from datetime import date
from decimal import Decimal

import pytest
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import Role
from app.repositories.rbac_repo import PermissionRepository, RoleRepository
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def _create_staff_and_login(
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
    db.commit()

    resp = client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": "StaffStrong#2026"},
    )
    assert resp.status_code == 200
    return resp.cookies["asl_csrf_token"]


def test_market_prices_pricing_engine_suggestions_and_approval_flow(
    client: TestClient, db_session: Session
) -> None:
    # Create custom catalog + pricing approver role
    sync_rbac_registry(db_session)
    perm_repo = PermissionRepository(db_session)
    role_repo = RoleRepository(db_session)
    perms = perm_repo.get_by_codes(
        [
            "products.read",
            "products.manage",
            "pricing.read",
            "pricing.manage",
            "pricing.approve",
        ]
    )
    approver_role = Role(
        slug="pricing_approver_custom",
        name="Pricing Approver Custom",
        description="Custom role with products and pricing approval",
        category="internal_staff",
        is_system=False,
        is_active=True,
    )
    role_repo.create(approver_role)
    role_repo.replace_role_permissions(approver_role.id, [p.id for p in perms])
    db_session.commit()

    approver_csrf = _create_staff_and_login(
        client,
        db_session,
        email="approver@aslfarm.test",
        role_slug="pricing_approver_custom",
    )

    # 1. Create a product
    cats = client.get("/api/v1/product-categories").json()
    veg_cat = next(c for c in cats if c["slug"] == "vegetables")
    prod_resp = client.post(
        "/api/v1/products",
        json={
            "name": "Tomato",
            "hindi_name": "टमाटर",
            "category_id": veg_cat["id"],
            "base_unit": "kg",
        },
        headers={"X-CSRF-Token": approver_csrf},
    )
    assert prod_resp.status_code == 201
    product_id = prod_resp.json()["id"]

    # 2. Bulk upsert daily market rates
    today_str = str(date.today())
    mr_resp = client.post(
        "/api/v1/pricing/market-rates/bulk",
        json={
            "items": [
                {
                    "product_id": product_id,
                    "price_date": today_str,
                    "farmer_existing_price": "20.00",
                    "mandi_wholesale_price": "25.00",
                    "customer_existing_price": "40.00",
                    "market_name": "Azadpur Mandi",
                }
            ]
        },
        headers={"X-CSRF-Token": approver_csrf},
    )
    assert mr_resp.status_code == 201
    assert mr_resp.json()[0]["market_name"] == "Azadpur Mandi"

    # 3. Configure pricing rule:
    # Target farmer benefit = ₹2, target customer discount = ₹4
    # Suggested purchase = 20 + 2 = 22
    # Suggested selling = 40 - 4 = 36
    # Wastage = 10%, Operating cost = 2.00
    # Estimated cost = 22 / 0.90 + 2.00 = 24.444... + 2.00 = 26.44
    # Contribution = 36 - 26.44 = 9.56
    # Margin = 9.56 / 36 * 100 = 26.56% (>= 15% min margin -> objectives met!)
    rule_resp = client.put(
        f"/api/v1/pricing/rules/{product_id}",
        json={
            "target_farmer_benefit_rs": "2.00",
            "target_customer_discount_rs": "4.00",
            "estimated_operating_cost_per_unit": "2.00",
            "estimated_wastage_percent": "10.00",
            "min_margin_percent": "15.00",
        },
        headers={"X-CSRF-Token": approver_csrf},
    )
    assert rule_resp.status_code == 200

    ws_resp = client.get("/api/v1/pricing/workspace")
    assert ws_resp.status_code == 200
    row = ws_resp.json()["data"][0]
    sugg = row["suggestion"]
    assert sugg["objectives_met"] is True
    assert Decimal(sugg["suggested_purchase_price"]) == Decimal("22.00")
    assert Decimal(sugg["suggested_selling_price"]) == Decimal("36.00")
    assert Decimal(sugg["metrics"]["estimated_cost_per_unit"]) == Decimal("26.44")
    assert Decimal(sugg["metrics"]["contribution_per_unit"]) == Decimal("9.56")
    assert Decimal(sugg["metrics"]["contribution_margin_percent"]) == Decimal("26.56")
    assert Decimal(sugg["metrics"]["farmer_benefit_rs"]) == Decimal("2.00")
    assert Decimal(sugg["metrics"]["customer_savings_rs"]) == Decimal("4.00")

    # 4. Update rule to impossible targets -> warning displayed, objectives_met=False
    bad_rule_resp = client.put(
        f"/api/v1/pricing/rules/{product_id}",
        json={
            "target_farmer_benefit_rs": "15.00",
            "target_customer_discount_rs": "10.00",
            "estimated_operating_cost_per_unit": "2.00",
            "estimated_wastage_percent": "10.00",
            "min_margin_percent": "20.00",
        },
        headers={"X-CSRF-Token": approver_csrf},
    )
    assert bad_rule_resp.status_code == 200
    ws_bad = client.get("/api/v1/pricing/workspace").json()["data"][0]["suggestion"]
    assert ws_bad["objectives_met"] is False
    assert "cannot be achieved simultaneously" in ws_bad["warning_message"]

    # 5. Sales Manager (pricing.manage without pricing.approve) cannot publish immediately
    sales_csrf = _create_staff_and_login(
        client,
        db_session,
        email="sales@aslfarm.test",
        role_slug=UserRole.SALES_MANAGER.value,
    )
    forbidden_pub = client.post(
        "/api/v1/pricing/proposals/bulk",
        json={
            "items": [
                {
                    "product_id": product_id,
                    "farmer_purchase_price": "22.00",
                    "customer_selling_price": "36.00",
                    "effective_date": today_str,
                    "publish_immediately": True,
                }
            ]
        },
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert forbidden_pub.status_code == 403

    # Override without reason rejected (400)
    missing_reason = client.post(
        "/api/v1/pricing/proposals/bulk",
        json={
            "items": [
                {
                    "product_id": product_id,
                    "farmer_purchase_price": "22.00",
                    "customer_selling_price": "36.00",
                    "effective_date": today_str,
                    "is_override": True,
                }
            ]
        },
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert missing_reason.status_code == 400

    # Sales Manager submits proposal (pending_approval, is_current=False)
    prop_resp = client.post(
        "/api/v1/pricing/proposals/bulk",
        json={
            "items": [
                {
                    "product_id": product_id,
                    "farmer_purchase_price": "22.00",
                    "customer_selling_price": "36.00",
                    "effective_date": today_str,
                    "is_override": True,
                    "override_reason": "Seasonal festival rate",
                    "publish_immediately": False,
                }
            ]
        },
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert prop_resp.status_code == 201
    proposal = prop_resp.json()[0]
    assert proposal["approval_status"] == "pending_approval"
    assert proposal["is_current"] is False

    # 6. Approver logs back in and approves -> published & current
    login_approver = client.post(
        "/api/v1/auth/login",
        json={"identifier": "approver@aslfarm.test", "password": "StaffStrong#2026"},
    )
    assert login_approver.status_code == 200
    approver_csrf2 = login_approver.cookies["asl_csrf_token"]

    approve_resp = client.post(
        f"/api/v1/pricing/prices/{proposal['id']}/decision",
        json={"action": "approve"},
        headers={"X-CSRF-Token": approver_csrf2},
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["approval_status"] == "approved"
    assert approve_resp.json()["is_current"] is True

    # Publish a second approved price -> previous price preserved in history with is_current=False
    pub2_resp = client.post(
        "/api/v1/pricing/proposals/bulk",
        json={
            "items": [
                {
                    "product_id": product_id,
                    "farmer_purchase_price": "23.00",
                    "customer_selling_price": "38.00",
                    "effective_date": today_str,
                    "publish_immediately": True,
                }
            ]
        },
        headers={"X-CSRF-Token": approver_csrf2},
    )
    assert pub2_resp.status_code == 201
    assert pub2_resp.json()[0]["is_current"] is True

    hist_resp = client.get(f"/api/v1/pricing/history?product_id={product_id}")
    assert hist_resp.status_code == 200
    assert hist_resp.json()["meta"]["total_items"] == 2
    currents = [item for item in hist_resp.json()["data"] if item["price"]["is_current"]]
    assert len(currents) == 1
    assert Decimal(currents[0]["price"]["customer_selling_price"]) == Decimal("38.00")

    # 7. Customer cannot access /api/v1/pricing/* and never sees internal costs on /products/{id}
    _create_staff_and_login(
        client,
        db_session,
        email="customer@aslfarm.test",
        role_slug=UserRole.CUSTOMER.value,
        category=AccountCategory.CUSTOMER.value,
    )
    assert client.get("/api/v1/pricing/workspace").status_code == 403
    assert client.get("/api/v1/pricing/market-rates").status_code == 403
    cust_prod = client.get(f"/api/v1/products/{product_id}")
    assert cust_prod.status_code == 200
    cp = cust_prod.json()["current_price"]
    assert cp["customer_selling_price"] == "38.00"
    assert cp["farmer_purchase_price"] is None
    assert cp["operating_cost_per_unit"] is None
    assert cp["contribution_margin_percent"] is None


def test_future_dated_approved_price_auto_activates_by_date() -> None:
    from datetime import datetime, timedelta
    from types import SimpleNamespace

    from app.utils.pricing import resolve_current_approved_price

    today = date(2026, 12, 26)
    yesterday = today - timedelta(days=1)
    tomorrow = today + timedelta(days=1)

    p_old = SimpleNamespace(
        approval_status="approved",
        effective_date=yesterday,
        is_current=True,
        created_at=datetime(2026, 12, 25, 8, 0),
        customer_selling_price=Decimal("30.00"),
    )
    p_scheduled_today = SimpleNamespace(
        approval_status="approved",
        effective_date=today,
        is_current=False,  # Simulates pre-approved yesterday while effective_date was in future
        created_at=datetime(2026, 12, 25, 9, 0),
        customer_selling_price=Decimal("35.00"),
    )
    p_future = SimpleNamespace(
        approval_status="approved",
        effective_date=tomorrow,
        is_current=False,
        created_at=datetime(2026, 12, 25, 10, 0),
        customer_selling_price=Decimal("40.00"),
    )

    assert (
        resolve_current_approved_price([p_old, p_scheduled_today, p_future], as_of_date=yesterday)
        is p_old
    )
    assert (
        resolve_current_approved_price([p_old, p_scheduled_today, p_future], as_of_date=today)
        is p_scheduled_today
    )
    assert (
        resolve_current_approved_price([p_old, p_scheduled_today, p_future], as_of_date=tomorrow)
        is p_future
    )
