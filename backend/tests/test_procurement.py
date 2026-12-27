"""Tests for Phase 11 & 12 Demand Consolidation and Farmer Procurement (MVP)."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import UserRole, hash_password
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import Role, ScopeType
from app.repositories.rbac_repo import PermissionRepository, RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def _login_staff(client: TestClient, db: Session, *, email: str, role_slug: str) -> str:
    sync_rbac_registry(db)
    user = User(
        full_name=f"User {role_slug}",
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


def test_demand_consolidation_farmer_selection_and_po_lifecycle(
    client: TestClient, db_session: Session
) -> None:
    sync_rbac_registry(db_session)
    perms = PermissionRepository(db_session).get_by_codes(
        [
            "products.read",
            "products.manage",
            "pricing.read",
            "pricing.manage",
            "pricing.approve",
            "customers.read",
            "customers.create",
            "farmers.read",
            "farmers.create",
            "farmers.update",
            "orders.read",
            "orders.create",
            "orders.update",
            "procurement.read",
            "procurement.manage",
        ]
    )
    all_ops = Role(
        name="Full Procurement Ops",
        slug="full_proc_ops",
        category="internal_staff",
        is_system=False,
        is_active=True,
    )
    RoleRepository(db_session).create(all_ops)
    RoleRepository(db_session).replace_role_permissions(all_ops.id, [p.id for p in perms])
    db_session.commit()

    csrf = _login_staff(
        client, db_session, email="proc.mgr@aslfarm.test", role_slug="full_proc_ops"
    )

    # 1. Create product + publish price (purchase=20, selling=30)
    cats = client.get("/api/v1/product-categories").json()
    veg_cat = next(c for c in cats if c["slug"] == "vegetables")
    prod = client.post(
        "/api/v1/products",
        json={
            "name": "Potato",
            "hindi_name": "आलू",
            "category_id": veg_cat["id"],
            "base_unit": "kg",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    product_id = prod["id"]

    today_str = str(date.today())
    tomorrow_str = str(date.today() + timedelta(days=1))

    client.post(
        "/api/v1/pricing/proposals/bulk",
        json={
            "items": [
                {
                    "product_id": product_id,
                    "farmer_purchase_price": "20.00",
                    "customer_selling_price": "30.00",
                    "effective_date": today_str,
                    "publish_immediately": True,
                }
            ]
        },
        headers={"X-CSRF-Token": csrf},
    )

    # 2. Create customer + confirmed order for 50 kg tomorrow, plus 1 pending order (excluded)
    cust = client.post(
        "/api/v1/customers",
        json={
            "business_name": "Metro Hotel",
            "contact_person_name": "Vikram",
            "mobile_number": "+919833333333",
            "customer_type": "hotel",
            "delivery_address": "10 CP, Delhi",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()

    o1 = client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust["id"],
            "source": "whatsapp",
            "items": [{"product_id": product_id, "quantity": "50.000"}],
            "requested_delivery_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    client.post(
        f"/api/v1/orders/{o1['id']}/transition",
        json={"to_status": "confirmed"},
        headers={"X-CSRF-Token": csrf},
    )

    # Pending order should NOT count toward confirmed demand yet
    client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust["id"],
            "source": "phone_call",
            "items": [{"product_id": product_id, "quantity": "20.000"}],
            "requested_delivery_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": csrf},
    )

    # 3. Check daily demand -> 50 kg shortage
    demand = client.get(f"/api/v1/procurement/demand?target_date={tomorrow_str}").json()
    assert demand["total_products"] == 1
    assert Decimal(demand["items"][0]["customer_demand"]) == Decimal("50.000")
    assert Decimal(demand["items"][0]["remaining_shortage"]) == Decimal("50.000")

    # 4. Create two farmers with availability
    f1 = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Ramesh Yadav",
            "mobile_number": "+919844444444",
            "village": "Sonipat",
            "district": "Sonipat",
            "pickup_address": "Farm Gate 1, Sonipat",
            "preferred_communication": "whatsapp",
            "preferred_language": "hi",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    av1_resp = client.post(
        f"/api/v1/farmers/{f1['id']}/availability",
        json={
            "product_id": product_id,
            "product_name": "Potato",
            "available_quantity": "40.000",
            "unit": "kg",
            "expected_purchase_price": "19.00",
            "availability_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert av1_resp.status_code == 201
    av1 = av1_resp.json()

    # Stale past availability should NOT be returned as a suggested availability candidate
    stale_resp = client.post(
        f"/api/v1/farmers/{f1['id']}/availability",
        json={
            "product_id": product_id,
            "product_name": "Potato",
            "available_quantity": "99.000",
            "unit": "kg",
            "expected_purchase_price": "15.00",
            "availability_date": str(date.today() - timedelta(days=5)),
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert stale_resp.status_code == 201
    stale_id = stale_resp.json()["id"]

    candidates = client.get(
        f"/api/v1/procurement/farmer-candidates?product_id={product_id}"
    ).json()
    assert len(candidates) == 1
    assert candidates[0]["availability_id"] == av1["id"]
    assert all(c["availability_id"] != stale_id for c in candidates)
    assert candidates[0]["is_suggested"] is True
    assert Decimal(candidates[0]["remaining_available"]) == Decimal("40.000")

    # 5. Excess purchase without reason fails (400)
    excess_bad = client.post(
        "/api/v1/procurement/purchase-orders",
        json={
            "farmer_id": f1["id"],
            "demand_date": tomorrow_str,
            "expected_collection_date": tomorrow_str,
            "items": [
                {
                    "product_id": product_id,
                    "required_quantity": "60.000",
                    "agreed_purchase_price": "19.00",
                }
            ],
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert excess_bad.status_code == 400

    # 6. Create valid PO for 40 kg @ ₹28 (triggers margin warning vs ₹30 selling price!)
    po_resp = client.post(
        "/api/v1/procurement/purchase-orders",
        json={
            "farmer_id": f1["id"],
            "demand_date": tomorrow_str,
            "expected_collection_date": tomorrow_str,
            "items": [
                {
                    "product_id": product_id,
                    "availability_id": av1["id"],
                    "required_quantity": "40.000",
                    "agreed_purchase_price": "28.00",
                }
            ],
            "send_for_confirmation": True,
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert po_resp.status_code == 201
    po = po_resp.json()
    assert po["po_number"] == "PO-00001"
    assert po["status"] == "awaiting_confirmation"
    assert po["margin_warning"] is not None
    assert "आलू" in po["whatsapp_message_hi"]
    assert "Potato" in po["whatsapp_message_en"]

    # Double allocation on av1 is blocked (remaining_available is 0)
    double_alloc = client.post(
        "/api/v1/procurement/purchase-orders",
        json={
            "farmer_id": f1["id"],
            "demand_date": tomorrow_str,
            "expected_collection_date": tomorrow_str,
            "items": [
                {
                    "product_id": product_id,
                    "availability_id": av1["id"],
                    "required_quantity": "5.000",
                    "agreed_purchase_price": "19.00",
                }
            ],
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert double_alloc.status_code == 400

    # 7. Record partial farmer acceptance (30 kg of 40 kg) -> shortage updates from 10 to 20 kg!
    part_resp = client.post(
        f"/api/v1/procurement/purchase-orders/{po['id']}/farmer-response",
        json={
            "response": "partially_accepted",
            "item_confirmations": [
                {"item_id": po["items"][0]["id"], "confirmed_quantity": "30.000"}
            ],
            "notes": "Can supply 30 kg tomorrow",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert part_resp.status_code == 200
    assert part_resp.json()["status"] == "partially_confirmed"
    assert Decimal(part_resp.json()["total_amount"]) == Decimal("840.00")

    demand_after = client.get(f"/api/v1/procurement/demand?target_date={tomorrow_str}").json()
    assert Decimal(demand_after["items"][0]["confirmed_procurement_qty"]) == Decimal("30.000")
    assert Decimal(demand_after["items"][0]["remaining_shortage"]) == Decimal("20.000")

    # Warehouse available inventory (on_hand - reserved) reduces remaining shortage
    from uuid import UUID

    from app.models.warehouse import InventoryItem

    db_session.add(
        InventoryItem(
            product_id=UUID(product_id),
            unit="kg",
            quantity_on_hand=Decimal("12.000"),
            reserved_quantity=Decimal("2.000"),
        )
    )
    db_session.commit()
    demand_with_inv = client.get(
        f"/api/v1/procurement/demand?target_date={tomorrow_str}"
    ).json()
    assert Decimal(demand_with_inv["items"][0]["available_inventory"]) == Decimal("10.000")
    assert Decimal(demand_with_inv["items"][0]["remaining_shortage"]) == Decimal("10.000")

    # 8. Transition PO to ready_for_collection -> received
    ready = client.post(
        f"/api/v1/procurement/purchase-orders/{po['id']}/transition",
        json={"to_status": "ready_for_collection"},
        headers={"X-CSRF-Token": csrf},
    )
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready_for_collection"

    rec = client.post(
        f"/api/v1/procurement/purchase-orders/{po['id']}/transition",
        json={"to_status": "received"},
        headers={"X-CSRF-Token": csrf},
    )
    assert rec.status_code == 200
    assert rec.json()["status"] == "received"

    # Verify farmer ledger received the matching CREDIT_PURCHASE entry
    from app.models.finance import FarmerLedgerEntry, LedgerEntryType
    from sqlalchemy import select

    ledger_entries = list(
        db_session.scalars(
            select(FarmerLedgerEntry).where(
                FarmerLedgerEntry.reference_type == "purchase_order",
                FarmerLedgerEntry.reference_id == po["id"],
            )
        ).all()
    )
    assert len(ledger_entries) == 1
    assert ledger_entries[0].entry_type == LedgerEntryType.CREDIT_PURCHASE.value
    assert ledger_entries[0].amount == Decimal("840.00")

    # Repeated transition to received is rejected (no duplicate credit)
    dup_rec = client.post(
        f"/api/v1/procurement/purchase-orders/{po['id']}/transition",
        json={"to_status": "received"},
        headers={"X-CSRF-Token": csrf},
    )
    assert dup_rec.status_code == 400

    # Direct draft -> confirmed requires procurement.approve
    draft_po = client.post(
        "/api/v1/procurement/purchase-orders",
        json={
            "farmer_id": f1["id"],
            "demand_date": tomorrow_str,
            "expected_collection_date": tomorrow_str,
            "items": [
                {
                    "product_id": product_id,
                    "required_quantity": "5.000",
                    "agreed_purchase_price": "19.00",
                }
            ],
            "send_for_confirmation": False,
            "is_manual_stock": True,
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    assert draft_po["status"] == "draft"
    denied_confirm = client.post(
        f"/api/v1/procurement/purchase-orders/{draft_po['id']}/transition",
        json={"to_status": "confirmed"},
        headers={"X-CSRF-Token": csrf},
    )
    assert denied_confirm.status_code == 403

    approve_role = Role(
        name="Proc Approver",
        slug="proc_approver_role",
        category="internal_staff",
        is_system=False,
        is_active=True,
    )
    RoleRepository(db_session).create(approve_role)
    ap_perms = PermissionRepository(db_session).get_by_codes(
        ["procurement.read", "procurement.manage", "procurement.approve"]
    )
    RoleRepository(db_session).replace_role_permissions(
        approve_role.id, [p.id for p in ap_perms]
    )
    db_session.commit()
    ap_csrf = _login_staff(
        client, db_session, email="proc.approver@aslfarm.test", role_slug="proc_approver_role"
    )
    ok_confirm = client.post(
        f"/api/v1/procurement/purchase-orders/{draft_po['id']}/transition",
        json={"to_status": "confirmed"},
        headers={"X-CSRF-Token": ap_csrf},
    )
    assert ok_confirm.status_code == 200
    assert ok_confirm.json()["status"] == "confirmed"

    # Partial acceptance omitting any item on a multi-item PO must fail (400)
    mgr_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "proc.mgr@aslfarm.test", "password": "StaffStrong#2026"},
    )
    assert mgr_login.status_code == 200
    csrf = mgr_login.cookies["asl_csrf_token"]
    p2 = client.post(
        "/api/v1/products",
        json={
            "name": "Carrot",
            "hindi_name": "गाजर",
            "category_id": veg_cat["id"],
            "base_unit": "kg",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    multi_po = client.post(
        "/api/v1/procurement/purchase-orders",
        json={
            "farmer_id": f1["id"],
            "demand_date": tomorrow_str,
            "expected_collection_date": tomorrow_str,
            "items": [
                {
                    "product_id": product_id,
                    "required_quantity": "5.000",
                    "agreed_purchase_price": "19.00",
                },
                {
                    "product_id": p2["id"],
                    "required_quantity": "8.000",
                    "agreed_purchase_price": "25.00",
                },
            ],
            "send_for_confirmation": True,
            "is_manual_stock": True,
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    incomplete_partial = client.post(
        f"/api/v1/procurement/purchase-orders/{multi_po['id']}/farmer-response",
        json={
            "response": "partially_accepted",
            "item_confirmations": [
                {"item_id": multi_po["items"][0]["id"], "confirmed_quantity": "3.000"}
            ],
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert incomplete_partial.status_code == 400

    # 9. Customer cannot access procurement endpoints (403)
    _login_staff(
        client,
        db_session,
        email="cust.block@aslfarm.test",
        role_slug=UserRole.CUSTOMER.value,
    )
    assert client.get("/api/v1/procurement/demand").status_code == 403
