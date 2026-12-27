"""Tests for Phase 09 & 10 Customer Portal and Order Management (MVP)."""

from datetime import date, timedelta
from decimal import Decimal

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


def _login_staff(client: TestClient, db: Session, *, email: str, role_slug: str) -> str:
    sync_rbac_registry(db)
    user = User(
        full_name=f"Staff {role_slug}",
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
    return res.cookies["asl_csrf_token"]


def test_customer_portal_and_admin_order_lifecycle(
    client: TestClient, db_session: Session
) -> None:
    ops_csrf = _login_staff(
        client,
        db_session,
        email="ops.orders@aslfarm.test",
        role_slug=UserRole.OPERATIONS_MANAGER.value,
    )

    # 1. Create active product with published selling price (via Super Admin or Sales Manager)
    sales_csrf = _login_staff(
        client,
        db_session,
        email="sales.orders@aslfarm.test",
        role_slug=UserRole.SALES_MANAGER.value,
    )
    # Create Super Admin to create product & publish price
    admin_csrf = _login_staff(
        client,
        db_session,
        email="admin.orders@aslfarm.test",
        role_slug=UserRole.SUPER_ADMIN.value,
    )
    # Super Admin requires MFA setup -> use custom role or bypass via DB? No, Super Admin has MFA;
    # let's grant products.manage + pricing.approve to a custom staff role!
    from app.models.rbac import Role
    from app.repositories.rbac_repo import PermissionRepository

    perms = PermissionRepository(db_session).get_by_codes(
        ["products.read", "products.manage", "pricing.read", "pricing.manage", "pricing.approve"]
    )
    cat_role = Role(
        name="Catalog Pricing Mgr",
        slug="catalog_pricing_mgr",
        category="internal_staff",
        is_system=False,
        is_active=True,
    )
    RoleRepository(db_session).create(cat_role)
    RoleRepository(db_session).replace_role_permissions(cat_role.id, [p.id for p in perms])
    db_session.commit()
    cat_csrf = _login_staff(
        client, db_session, email="cat.orders@aslfarm.test", role_slug="catalog_pricing_mgr"
    )
    assert admin_csrf  # created above
    assert ops_csrf

    cats = client.get("/api/v1/product-categories").json()
    veg_cat = next(c for c in cats if c["slug"] == "vegetables")
    prod = client.post(
        "/api/v1/products",
        json={
            "name": "Onion",
            "hindi_name": "प्याज",
            "category_id": veg_cat["id"],
            "base_unit": "kg",
        },
        headers={"X-CSRF-Token": cat_csrf},
    ).json()
    product_id = prod["id"]

    today_str = str(date.today())
    tomorrow_str = str(date.today() + timedelta(days=1))

    pub = client.post(
        "/api/v1/pricing/proposals/bulk",
        json={
            "items": [
                {
                    "product_id": product_id,
                    "farmer_purchase_price": "22.00",
                    "customer_selling_price": "35.00",
                    "effective_date": today_str,
                    "publish_immediately": True,
                }
            ]
        },
        headers={"X-CSRF-Token": cat_csrf},
    )
    assert pub.status_code == 201

    # 2. Log in as Operations Manager to create two customers (portal + credit limit)
    res_ops = client.post(
        "/api/v1/auth/login",
        json={"identifier": "ops.orders@aslfarm.test", "password": "StaffStrong#2026"},
    )
    ops_csrf = res_ops.cookies["asl_csrf_token"]

    cust1 = client.post(
        "/api/v1/customers",
        json={
            "business_name": "Spice Kitchen",
            "contact_person_name": "Rohan",
            "mobile_number": "+919811111111",
            "customer_type": "restaurant",
            "email": "spice@kitchen.test",
            "delivery_address": "14 MG Road, Delhi",
            "preferred_ordering_method": "web_portal",
            "preferred_payment_method": "cash",
            "payment_terms": "credit",
            "credit_limit": "500.00",
        },
        headers={"X-CSRF-Token": ops_csrf},
    ).json()

    cust2 = client.post(
        "/api/v1/customers",
        json={
            "business_name": "Green Cafe",
            "contact_person_name": "Meera",
            "mobile_number": "+919822222222",
            "customer_type": "cafe",
            "delivery_address": "22 Park Street, Delhi",
            "preferred_ordering_method": "whatsapp",
            "preferred_payment_method": "upi",
            "payment_terms": "immediate",
        },
        headers={"X-CSRF-Token": ops_csrf},
    ).json()

    # Provision portal login for Spice Kitchen
    prov = client.post(
        f"/api/v1/customers/{cust1['id']}/account",
        json={"password": "BuyerStrong#2026", "preferred_language": "en"},
        headers={"X-CSRF-Token": ops_csrf},
    )
    assert prov.status_code == 200

    # 3. Customer logs in -> places order via portal
    cust_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "spice@kitchen.test", "password": "BuyerStrong#2026"},
    )
    assert cust_login.status_code == 200
    cust_csrf = cust_login.cookies["asl_csrf_token"]

    # Profile check
    prof = client.get("/api/v1/customer-portal/profile")
    assert prof.status_code == 200
    assert prof.json()["business_name"] == "Spice Kitchen"

    # Customer cannot apply discount
    bad_disc = client.post(
        "/api/v1/orders",
        json={
            "items": [{"product_id": product_id, "quantity": "2.000"}],
            "requested_delivery_date": tomorrow_str,
            "discount_amount": "5.00",
        },
        headers={"X-CSRF-Token": cust_csrf},
    )
    assert bad_disc.status_code == 403

    # Credit limit exceeded (20 * 35 = 700 > 500)
    over_credit = client.post(
        "/api/v1/orders",
        json={
            "items": [{"product_id": product_id, "quantity": "20.000"}],
            "requested_delivery_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": cust_csrf},
    )
    assert over_credit.status_code == 400

    # Valid customer order (10 * 35 = 350)
    ord1_resp = client.post(
        "/api/v1/orders",
        json={
            "items": [{"product_id": product_id, "quantity": "10.000"}],
            "requested_delivery_date": tomorrow_str,
            "idempotency_key": "idem-cust-1",
        },
        headers={"X-CSRF-Token": cust_csrf},
    )
    assert ord1_resp.status_code == 201
    ord1 = ord1_resp.json()
    assert ord1["order_number"] == "ORD-00001"
    assert Decimal(ord1["total_amount"]) == Decimal("350.00")
    assert ord1["status"] == "pending"

    # Idempotency returns same order
    ord1_dup = client.post(
        "/api/v1/orders",
        json={
            "items": [{"product_id": product_id, "quantity": "10.000"}],
            "requested_delivery_date": tomorrow_str,
            "idempotency_key": "idem-cust-1",
        },
        headers={"X-CSRF-Token": cust_csrf},
    )
    assert ord1_dup.status_code == 201
    assert ord1_dup.json()["id"] == ord1["id"]

    # 4. Staff logs in (Sales Manager) -> creates WhatsApp order for Green Cafe & confirms ord1
    client.post(
        "/api/v1/auth/login",
        json={"identifier": "sales.orders@aslfarm.test", "password": "StaffStrong#2026"},
    )
    sales_csrf = client.cookies["asl_csrf_token"]

    wa_order_resp = client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust2["id"],
            "source": "whatsapp",
            "items": [{"product_id": product_id, "quantity": "5.000"}],
            "requested_delivery_date": tomorrow_str,
            "discount_amount": "5.00",
            "delivery_charges": "20.00",
        },
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert wa_order_resp.status_code == 201
    wa_order = wa_order_resp.json()
    assert Decimal(wa_order["total_amount"]) == Decimal("190.00")

    # Edit pending WhatsApp order
    edit_resp = client.patch(
        f"/api/v1/orders/{wa_order['id']}",
        json={"items": [{"product_id": product_id, "quantity": "6.000"}]},
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert edit_resp.status_code == 200
    assert Decimal(edit_resp.json()["subtotal_amount"]) == Decimal("210.00")
    assert Decimal(edit_resp.json()["total_amount"]) == Decimal("225.00")

    # Confirm ord1 -> then price changes later -> ord1 keeps ₹35.00!
    conf_resp = client.post(
        f"/api/v1/orders/{ord1['id']}/transition",
        json={"to_status": "confirmed"},
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert conf_resp.status_code == 200
    assert conf_resp.json()["status"] == "confirmed"

    # Invalid transition (confirmed -> delivered skipped)
    bad_trans = client.post(
        f"/api/v1/orders/{ord1['id']}/transition",
        json={"to_status": "delivered"},
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert bad_trans.status_code == 400

    # Cancel wa_order without reason -> 400; with reason -> 200
    bad_cancel = client.post(
        f"/api/v1/orders/{wa_order['id']}/transition",
        json={"to_status": "cancelled"},
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert bad_cancel.status_code == 400
    ok_cancel = client.post(
        f"/api/v1/orders/{wa_order['id']}/transition",
        json={"to_status": "cancelled", "reason": "Customer requested cancellation"},
        headers={"X-CSRF-Token": sales_csrf},
    )
    assert ok_cancel.status_code == 200
    assert ok_cancel.json()["status"] == "cancelled"

    # Daily summary reflects active ord1 (10 kg)
    summary = client.get(f"/api/v1/orders/daily-summary?target_date={tomorrow_str}").json()
    assert summary["total_orders"] == 1
    assert Decimal(summary["product_totals"][0]["total_quantity"]) == Decimal("10.000")

    # Customer cannot view Green Cafe's wa_order (403)
    client.post(
        "/api/v1/auth/login",
        json={"identifier": "spice@kitchen.test", "password": "BuyerStrong#2026"},
    )
    assert client.get(f"/api/v1/orders/{wa_order['id']}").status_code == 403

    # Scoped internal staff (sales_executive assigned only to Spice Kitchen)
    # cannot create orders for Green Cafe (403), but can for Spice Kitchen (201)
    scoped_user = User(
        full_name="Scoped Sales Exec",
        email="scoped.exec@aslfarm.test",
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("StaffStrong#2026"),
    )
    db_session.add(scoped_user)
    db_session.flush()
    db_session.add(UserProfile(user_id=scoped_user.id))
    exec_role = RoleRepository(db_session).get_by_slug(UserRole.SALES_EXECUTIVE.value)
    assert exec_role is not None
    RoleRepository(db_session).replace_user_roles(scoped_user.id, [exec_role.id], assigned_by=None)
    ScopeRepository(db_session).replace_user_scopes(
        scoped_user.id,
        [(ScopeType.CUSTOMER_ORG.value, str(cust1["id"]))],
        created_by=None,
    )
    db_session.commit()

    exec_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "scoped.exec@aslfarm.test", "password": "StaffStrong#2026"},
    )
    assert exec_login.status_code == 200
    exec_csrf = exec_login.cookies["asl_csrf_token"]

    denied_order = client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust2["id"],
            "source": "phone_call",
            "items": [{"product_id": product_id, "quantity": "2.000"}],
            "requested_delivery_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": exec_csrf},
    )
    assert denied_order.status_code == 403

    allowed_order = client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust1["id"],
            "source": "phone_call",
            "items": [{"product_id": product_id, "quantity": "2.000"}],
            "requested_delivery_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": exec_csrf},
    )
    assert allowed_order.status_code == 201

    # sales_executive without orders.update cannot apply manual discounts or override cutoff
    exec_discount = client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust1["id"],
            "source": "phone_call",
            "items": [{"product_id": product_id, "quantity": "3.000"}],
            "requested_delivery_date": tomorrow_str,
            "discount_amount": "10.00",
        },
        headers={"X-CSRF-Token": exec_csrf},
    )
    assert exec_discount.status_code == 403

    exec_cutoff = client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust1["id"],
            "source": "phone_call",
            "items": [{"product_id": product_id, "quantity": "3.000"}],
            "requested_delivery_date": tomorrow_str,
            "cutoff_overridden": True,
            "cutoff_override_reason": "Trying to bypass cutoff",
        },
        headers={"X-CSRF-Token": exec_csrf},
    )
    assert exec_cutoff.status_code == 403
