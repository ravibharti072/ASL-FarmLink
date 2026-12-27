"""Tests for Phase 13 & 14 Farmer Portal and WhatsApp Integration (MVP)."""

import hashlib
import hmac
import json
from datetime import date, timedelta
from decimal import Decimal

import pytest
from app.core.config import get_settings
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.core.security import hash_password
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.rbac import Role, ScopeType
from app.repositories.rbac_repo import PermissionRepository, RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


@pytest.fixture(autouse=True)
def _reset_limits() -> None:
    clear_local_rate_limits()


def _login_custom_staff(client: TestClient, db: Session, *, email: str) -> str:
    sync_rbac_registry(db)
    perms = PermissionRepository(db).get_by_codes(
        [
            "products.read",
            "products.manage",
            "pricing.read",
            "pricing.manage",
            "pricing.approve",
            "farmers.read",
            "farmers.create",
            "farmers.update",
            "customers.read",
            "customers.create",
            "orders.read",
            "orders.create",
            "orders.update",
            "procurement.read",
            "procurement.manage",
            "automation.read",
            "automation.manage",
        ]
    )
    role = RoleRepository(db).get_by_slug("phase13_ops")
    if role is None:
        role = Role(
            name="Phase 13 Ops",
            slug="phase13_ops",
            category="internal_staff",
            is_system=False,
            is_active=True,
        )
        RoleRepository(db).create(role)
        RoleRepository(db).replace_role_permissions(role.id, [p.id for p in perms])

    user = User(
        full_name="Phase 13 Staff",
        email=email,
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("StaffStrong#2026"),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id))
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


def test_farmer_portal_and_whatsapp_workflows(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "WHATSAPP_API_ENABLED", True)
    monkeypatch.setattr(settings, "WHATSAPP_PROVIDER", "meta")
    monkeypatch.setattr(settings, "WHATSAPP_WEBHOOK_VERIFY_TOKEN", "verify_secret_123")
    monkeypatch.setattr(settings, "WHATSAPP_APP_SECRET", "app_secret_123")
    import uuid

    monkeypatch.setattr(
        "app.integrations.whatsapp.MetaWhatsAppClient.send_message_sync",
        lambda self, **kwargs: {
            "meta_message_id": f"wamid.test.{uuid.uuid4().hex[:16]}",
            "provider": "meta",
            "status": "sent",
        },
    )

    csrf = _login_custom_staff(client, db_session, email="ops.wa@aslfarm.test")

    # 1. Webhook GET verification
    bad_ver = client.get(
        "/api/v1/webhooks/whatsapp",
        params={"hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "12345"},
    )
    assert bad_ver.status_code == 403
    ok_ver = client.get(
        "/api/v1/webhooks/whatsapp",
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "verify_secret_123",
            "hub.challenge": "12345",
        },
    )
    assert ok_ver.status_code == 200
    assert ok_ver.text == "12345"

    # 2. Setup product + published price + customer + confirmed order + farmer
    cats = client.get("/api/v1/product-categories").json()
    veg_cat = next(c for c in cats if c["slug"] == "vegetables")
    prod = client.post(
        "/api/v1/products",
        json={
            "name": "Cauliflower",
            "hindi_name": "फूलगोभी",
            "category_id": veg_cat["id"],
            "base_unit": "kg",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    today_str = str(date.today())
    tomorrow_str = str(date.today() + timedelta(days=1))

    client.post(
        "/api/v1/pricing/proposals/bulk",
        json={
            "items": [
                {
                    "product_id": prod["id"],
                    "farmer_purchase_price": "18.00",
                    "customer_selling_price": "32.00",
                    "effective_date": today_str,
                    "publish_immediately": True,
                }
            ]
        },
        headers={"X-CSRF-Token": csrf},
    )

    cust = client.post(
        "/api/v1/customers",
        json={
            "business_name": "Royal Caterers",
            "contact_person_name": "Anil",
            "mobile_number": "+919855555555",
            "customer_type": "caterer",
            "delivery_address": "55 Civil Lines",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()

    ord1 = client.post(
        "/api/v1/orders",
        json={
            "customer_id": cust["id"],
            "source": "whatsapp",
            "items": [{"product_id": prod["id"], "quantity": "25.000"}],
            "requested_delivery_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    client.post(
        f"/api/v1/orders/{ord1['id']}/transition",
        json={"to_status": "confirmed"},
        headers={"X-CSRF-Token": csrf},
    )

    farmer = client.post(
        "/api/v1/farmers",
        json={
            "full_name": "Mahesh Singh",
            "mobile_number": "+919866666666",
            "village": "Karnal",
            "district": "Karnal",
            "pickup_address": "Plot 9, Karnal",
            "preferred_communication": "whatsapp",
            "preferred_language": "hi",
        },
        headers={"X-CSRF-Token": csrf},
    ).json()

    # Create PO awaiting confirmation -> triggers automatic WhatsApp message (dev provider)
    po = client.post(
        "/api/v1/procurement/purchase-orders",
        json={
            "farmer_id": farmer["id"],
            "demand_date": tomorrow_str,
            "expected_collection_date": tomorrow_str,
            "items": [
                {
                    "product_id": prod["id"],
                    "required_quantity": "25.000",
                    "agreed_purchase_price": "18.00",
                }
            ],
            "send_for_confirmation": True,
        },
        headers={"X-CSRF-Token": csrf},
    ).json()
    assert po["status"] == "awaiting_confirmation"

    # 3. Signed WhatsApp webhook from farmer: CHANGE_QTY:20 -> updates PO to partially_confirmed
    webhook_payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.inbound.farmer1",
                                    "from": "919866666666",
                                    "text": {"body": "CHANGE_QTY:20"},
                                }
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw = json.dumps(webhook_payload).encode("utf-8")
    sig = "sha256=" + hmac.new(b"app_secret_123", raw, hashlib.sha256).hexdigest()

    # Bad signature rejected
    assert (
        client.post(
            "/api/v1/webhooks/whatsapp",
            content=raw,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": "sha256=bad"},
        ).status_code
        == 403
    )

    wh_res = client.post(
        "/api/v1/webhooks/whatsapp",
        content=raw,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": sig},
    )
    assert wh_res.status_code == 200
    assert wh_res.json()["processed_messages"] == 1

    # Duplicate webhook event is ignored
    wh_dup = client.post(
        "/api/v1/webhooks/whatsapp",
        content=raw,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": sig},
    )
    assert wh_dup.status_code == 200
    assert wh_dup.json()["processed_messages"] == 0

    po_after = client.get(f"/api/v1/procurement/purchase-orders/{po['id']}").json()
    assert po_after["status"] == "partially_confirmed"
    assert Decimal(po_after["items"][0]["confirmed_quantity"]) == Decimal("20.000")

    # 4. Customer PRICE_LIST & unknown contact webhook
    cust_wh = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.inbound.cust1",
                                    "from": "919855555555",
                                    "text": {"body": "PRICE_LIST"},
                                },
                                {
                                    "id": "wamid.inbound.unk1",
                                    "from": "919877777777",
                                    "text": {"body": "Hello, I want to buy tomatoes"},
                                },
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw2 = json.dumps(cust_wh).encode("utf-8")
    sig2 = "sha256=" + hmac.new(b"app_secret_123", raw2, hashlib.sha256).hexdigest()
    assert (
        client.post(
            "/api/v1/webhooks/whatsapp",
            content=raw2,
            headers={"Content-Type": "application/json", "X-Hub-Signature-256": sig2},
        ).status_code
        == 200
    )

    convs = client.get("/api/v1/whatsapp/conversations").json()["data"]
    assert any(c["contact_type"] == "unknown" for c in convs)
    cust_conv = next(c for c in convs if c["contact_type"] == "customer")
    cust_detail = client.get(f"/api/v1/whatsapp/conversations/{cust_conv['id']}").json()
    assert any("₹32.00" in m["body"] for m in cust_detail["messages"])
    assert all("18.00" not in m["body"] for m in cust_detail["messages"])

    # 5. Provision Farmer Portal account -> Farmer logs in -> views PO & updates availability
    prov = client.post(
        f"/api/v1/farmers/{farmer['id']}/account",
        json={"password": "FarmerStrong#2026", "preferred_language": "hi"},
        headers={"X-CSRF-Token": csrf},
    )
    assert prov.status_code == 200

    # Automation trigger toggle check (including out-for-delivery dispatch trigger)
    triggers_list = client.get("/api/v1/whatsapp/triggers")
    assert triggers_list.status_code == 200
    assert any(t["trigger_key"] == "order_out_for_delivery" for t in triggers_list.json())
    trig_res = client.put(
        "/api/v1/whatsapp/triggers/order_confirmed",
        json={"is_enabled": False},
        headers={"X-CSRF-Token": csrf},
    )
    assert trig_res.status_code == 200
    assert trig_res.json()["is_enabled"] is False

    # Login as Farmer via mobile number
    f_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "+919866666666", "password": "FarmerStrong#2026"},
    )
    assert f_login.status_code == 200
    f_csrf = f_login.cookies["asl_csrf_token"]

    prof_resp = client.get("/api/v1/farmer-portal/profile").json()
    assert prof_resp["farmer_code"] == farmer["farmer_code"]
    f_pos = client.get("/api/v1/farmer-portal/purchase-orders").json()
    assert len(f_pos) == 1

    # Farmer adds availability via Farmer Portal
    av_res = client.post(
        "/api/v1/farmer-portal/availability",
        json={
            "product_name": "Cauliflower",
            "available_quantity": "50.000",
            "unit": "kg",
            "expected_purchase_price": "17.50",
            "availability_date": tomorrow_str,
        },
        headers={"X-CSRF-Token": f_csrf},
    )
    assert av_res.status_code == 201


def test_meta_template_parameter_sanitization(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.integrations.whatsapp import MetaWhatsAppClient, sanitize_template_param

    multiline = "Namaste Farmer,\nPO-00001\t\t25 kg\r\nTotal:     ₹450.00\nReply YES"
    cleaned = sanitize_template_param(multiline)
    assert "\n" not in cleaned
    assert "\r" not in cleaned
    assert "\t" not in cleaned
    assert "     " not in cleaned
    assert "PO-00001" in cleaned

    assert len(sanitize_template_param("x" * 1500)) == 1024

    captured: dict = {}

    class _FakeResp:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"messages": [{"id": "wamid.sanitized.1"}]}

    class _FakeClient:
        def __init__(self, timeout: float = 10.0) -> None:
            self.timeout = timeout

        def __enter__(self) -> "_FakeClient":
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def post(self, url: str, headers: dict, json: dict) -> _FakeResp:
            captured["url"] = url
            captured["json"] = json
            return _FakeResp()

    monkeypatch.setattr("app.integrations.whatsapp.httpx.Client", _FakeClient)
    wa = MetaWhatsAppClient(
        enabled=True,
        provider_mode="meta",
        phone_number_id="123456",
        access_token="test-token",
    )
    res = wa.send_message_sync(
        recipient_phone="+919800000000",
        message_type="template",
        body=multiline,
        template_name="po_created",
        language_code="hi",
    )
    assert res["meta_message_id"] == "wamid.sanitized.1"
    sent_text = captured["json"]["template"]["components"][0]["parameters"][0]["text"]
    assert "\n" not in sent_text
    assert "\t" not in sent_text
    assert "     " not in sent_text
