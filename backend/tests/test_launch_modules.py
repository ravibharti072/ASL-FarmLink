"""End-to-end tests for launch modules: Warehouse, Dispatch, Invoicing, and Farmer Payouts."""

from datetime import date
from decimal import Decimal

from app.core.permissions import sync_rbac_registry
from app.core.security import hash_password
from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.product import Product, ProductCategory
from app.models.rbac import Permission, Role, RolePermission, ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session


def _login_super_admin(client: TestClient, db: Session, email: str) -> str:
    sync_rbac_registry(db)
    user = User(
        full_name="Launch Admin",
        email=email,
        account_category=AccountCategory.INTERNAL_STAFF.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        is_mfa_enforced=False,
        password_hash=hash_password("StrongLaunch#2026"),
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id, designation="Ops Lead"))
    role = db.scalar(select(Role).where(Role.slug == "launch_ops_all"))
    if role is None:
        role = Role(
            slug="launch_ops_all",
            name="Launch Ops All",
            description="Test role with launch module permissions.",
            category="internal_staff",
            is_system=False,
            is_active=True,
        )
        db.add(role)
        db.flush()
        for code in (
            "inventory.read",
            "inventory.manage",
            "inventory.adjust",
            "quality.inspect",
            "logistics.manage",
            "deliveries.update",
            "finance.read",
            "finance.manage",
            "payments.approve",
        ):
            perm = db.scalar(select(Permission).where(Permission.code == code))
            assert perm is not None
            db.add(RolePermission(role_id=role.id, permission_id=perm.id))
        db.flush()
    RoleRepository(db).replace_user_roles(user.id, [role.id], assigned_by=None)
    ScopeRepository(db).replace_user_scopes(
        user.id, [(ScopeType.COMPANY.value, "*")], created_by=None
    )
    db.commit()

    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": email, "password": "StrongLaunch#2026"},
    )
    assert res.status_code == 200
    return res.cookies["asl_csrf_token"]


def test_warehouse_dispatch_invoicing_and_payouts(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_super_admin(client, db_session, "launch.admin@aslfarm.test")
    headers = {"X-CSRF-Token": csrf}

    # Seed minimal master records
    cat = ProductCategory(name="Vegetables", slug="vegetables")
    db_session.add(cat)
    db_session.flush()
    product = Product(
        product_code="PRD-90001",
        name="Tomato",
        hindi_name="टमाटर",
        category_id=cat.id,
        base_unit="kg",
        status="active",
    )
    customer = Customer(
        customer_code="CUS-90001",
        business_name="Green Bistro",
        customer_type="restaurant",
        contact_person_name="Anita",
        mobile_number="+919811111111",
        delivery_address="12 MG Road, Pune",
        status="active",
    )
    farmer = Farmer(
        farmer_code="FRM-90001",
        full_name="Suresh Patil",
        mobile_number="+919822222222",
        village="Baramati",
        district="Pune",
        pickup_address="Plot 4, Baramati",
        status="active",
    )
    db_session.add_all([product, customer, farmer])
    db_session.flush()

    order = Order(
        order_number="ORD-90001",
        customer_id=customer.id,
        status=OrderStatus.CONFIRMED.value,
        subtotal_amount=Decimal("1000.00"),
        total_amount=Decimal("1000.00"),
        requested_delivery_date=date.today(),
        delivery_address="12 MG Road, Pune",
        payment_method="upi",
    )
    db_session.add(order)
    db_session.commit()

    # 1. Warehouse intake & insufficient stock guard
    intake = client.post(
        "/api/v1/warehouse/movements",
        headers=headers,
        json={
            "product_id": str(product.id),
            "unit": "kg",
            "movement_type": "intake",
            "quantity": "100.000",
            "reorder_level": "20.000",
            "quality_grade": "A",
            "warehouse_location": "Cold Room 1",
            "reason": "Morning farm receipt",
        },
    )
    assert intake.status_code == 201

    bad_out = client.post(
        "/api/v1/warehouse/movements",
        headers=headers,
        json={
            "product_id": str(product.id),
            "unit": "kg",
            "movement_type": "dispatch",
            "quantity": "150.000",
        },
    )
    assert bad_out.status_code == 400

    wastage = client.post(
        "/api/v1/warehouse/movements",
        headers=headers,
        json={
            "product_id": str(product.id),
            "unit": "kg",
            "movement_type": "wastage",
            "quantity": "5.000",
            "reason": "Transit bruising",
        },
    )
    assert wastage.status_code == 201

    inv_list = client.get("/api/v1/warehouse/inventory")
    assert inv_list.status_code == 200
    assert Decimal(inv_list.json()[0]["quantity_on_hand"]) == Decimal("95.000")

    # 2. Dispatch route + stop delivery updates Order to delivered
    route_res = client.post(
        "/api/v1/dispatch/routes",
        headers=headers,
        json={
            "delivery_date": date.today().isoformat(),
            "driver_name": "Raju Driver",
            "driver_phone": "+919833333333",
            "vehicle_number": "MH12AB1234",
            "stops": [
                {
                    "order_id": str(order.id),
                    "customer_id": str(customer.id),
                    "stop_sequence": 1,
                    "contact_name": "Anita",
                    "contact_phone": "+919811111111",
                    "address_snapshot": "12 MG Road, Pune",
                }
            ],
        },
    )
    assert route_res.status_code == 201
    route_id = route_res.json()["id"]
    stop_id = route_res.json()["stops"][0]["id"]

    # Assigning the same order to a second active route is rejected
    dup_route = client.post(
        "/api/v1/dispatch/routes",
        headers=headers,
        json={
            "delivery_date": date.today().isoformat(),
            "driver_name": "Other Driver",
            "stops": [
                {
                    "order_id": str(order.id),
                    "customer_id": str(customer.id),
                    "stop_sequence": 1,
                    "contact_name": "Anita",
                    "address_snapshot": "12 MG Road, Pune",
                }
            ],
        },
    )
    assert dup_route.status_code == 400

    # Marking a stop delivered while the route is still planned is rejected
    premature_stop = client.patch(
        f"/api/v1/dispatch/stops/{stop_id}/status",
        headers=headers,
        json={"status": "delivered"},
    )
    assert premature_stop.status_code == 400

    # Dispatch route first (stops without phone must also move to out_for_delivery)
    no_phone_stop = client.post(
        f"/api/v1/dispatch/routes/{route_id}/stops",
        headers=headers,
        json={
            "contact_name": "Walk-in Drop",
            "address_snapshot": "99 FC Road, Pune",
        },
    )
    assert no_phone_stop.status_code == 201
    no_phone_stop_id = no_phone_stop.json()["id"]

    disp_res = client.patch(
        f"/api/v1/dispatch/routes/{route_id}/status",
        headers=headers,
        json={"status": "dispatched"},
    )
    assert disp_res.status_code == 200
    dispatched_stops = {s["id"]: s["status"] for s in disp_res.json()["stops"]}
    assert dispatched_stops[stop_id] == "out_for_delivery"
    assert dispatched_stops[no_phone_stop_id] == "out_for_delivery"

    stop_upd = client.patch(
        f"/api/v1/dispatch/stops/{stop_id}/status",
        headers=headers,
        json={
            "status": "delivered",
            "recipient_name": "Anita Chef",
            "pod_notes": "Delivered in 4 crates",
        },
    )
    assert stop_upd.status_code == 200
    db_session.refresh(order)
    assert order.status == OrderStatus.DELIVERED.value

    # Invoice subtotal exceeding linked order total is blocked
    inflated_inv = client.post(
        "/api/v1/finance/invoices",
        headers=headers,
        json={
            "customer_id": str(customer.id),
            "order_id": str(order.id),
            "invoice_date": date.today().isoformat(),
            "gst_type": "intra_state",
            "items": [
                {
                    "product_id": str(product.id),
                    "description": "Inflated Tomato",
                    "quantity": "100.000",
                    "unit": "kg",
                    "unit_price": "20.00",
                    "tax_rate_percent": "5",
                }
            ],
        },
    )
    assert inflated_inv.status_code == 400

    # 3. GST Invoice & Customer Payment
    inv_res = client.post(
        "/api/v1/finance/invoices",
        headers=headers,
        json={
            "customer_id": str(customer.id),
            "order_id": str(order.id),
            "invoice_date": date.today().isoformat(),
            "gst_type": "intra_state",
            "items": [
                {
                    "product_id": str(product.id),
                    "description": "Fresh Tomato Grade A",
                    "hsn_code": "0702",
                    "quantity": "50.000",
                    "unit": "kg",
                    "unit_price": "20.00",
                    "tax_rate_percent": "5",
                }
            ],
        },
    )
    assert inv_res.status_code == 201
    invoice_data = inv_res.json()
    assert Decimal(invoice_data["subtotal"]) == Decimal("1000.00")
    assert Decimal(invoice_data["cgst_amount"]) == Decimal("25.00")
    assert Decimal(invoice_data["sgst_amount"]) == Decimal("25.00")
    assert Decimal(invoice_data["total_amount"]) == Decimal("1050.00")

    # Partial payment syncs order.payment_status -> partially_paid & reduces credit exposure
    from app.repositories.order_repo import OrderRepository

    partial_pay_res = client.post(
        f"/api/v1/finance/invoices/{invoice_data['id']}/payments",
        headers=headers,
        json={
            "payment_date": date.today().isoformat(),
            "amount": "400.00",
            "payment_method": "upi",
            "reference_number": "UPI-REF-001A",
        },
    )
    assert partial_pay_res.status_code == 200
    assert partial_pay_res.json()["status"] == "partially_paid"
    db_session.refresh(order)
    assert order.payment_status == PaymentStatus.PARTIALLY_PAID.value
    assert OrderRepository(db_session).get_customer_unpaid_exposure(customer.id) == Decimal(
        "650.00"
    )

    # Full settlement syncs order.payment_status -> paid & clears credit exposure
    pay_res = client.post(
        f"/api/v1/finance/invoices/{invoice_data['id']}/payments",
        headers=headers,
        json={
            "payment_date": date.today().isoformat(),
            "amount": "650.00",
            "payment_method": "upi",
            "reference_number": "UPI-REF-001B",
        },
    )
    assert pay_res.status_code == 200
    assert pay_res.json()["status"] == "paid"
    db_session.refresh(order)
    assert order.payment_status == PaymentStatus.PAID.value
    assert OrderRepository(db_session).get_customer_unpaid_exposure(customer.id) == Decimal("0.00")

    # 4. Farmer Payout & Immutable Ledger
    po_res = client.post(
        "/api/v1/finance/payouts",
        headers=headers,
        json={
            "farmer_id": str(farmer.id),
            "payout_date": date.today().isoformat(),
            "amount": "750.00",
            "payment_method": "bank_transfer",
        },
    )
    assert po_res.status_code == 201
    payout_id = po_res.json()["id"]

    # Paying a draft payout directly must fail until approved
    unapproved = client.post(
        f"/api/v1/finance/payouts/{payout_id}/mark-paid",
        headers=headers,
        json={"reference_number": "NEFT-999111"},
    )
    assert unapproved.status_code == 400

    # Maker-checker: creator cannot approve their own payout
    self_approve = client.post(
        f"/api/v1/finance/payouts/{payout_id}/approve",
        headers=headers,
    )
    assert self_approve.status_code == 403

    # Second approver with payments.approve approves & marks paid
    approver_csrf = _login_super_admin(client, db_session, "launch.approver@aslfarm.test")
    approver_headers = {"X-CSRF-Token": approver_csrf}

    approved_res = client.post(
        f"/api/v1/finance/payouts/{payout_id}/approve",
        headers=approver_headers,
    )
    assert approved_res.status_code == 200
    assert approved_res.json()["status"] == "approved"

    # Maker-checker: creator still cannot settle (mark paid) their own payout after approval
    creator_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "launch.admin@aslfarm.test", "password": "StrongLaunch#2026"},
    )
    assert creator_login.status_code == 200
    creator_self_pay = client.post(
        f"/api/v1/finance/payouts/{payout_id}/mark-paid",
        headers={"X-CSRF-Token": creator_login.cookies["asl_csrf_token"]},
        json={"reference_number": "NEFT-SELF"},
    )
    assert creator_self_pay.status_code == 403

    # Re-authenticate as approver to complete settlement
    approver_relogin = client.post(
        "/api/v1/auth/login",
        json={"identifier": "launch.approver@aslfarm.test", "password": "StrongLaunch#2026"},
    )
    assert approver_relogin.status_code == 200
    approver_headers = {"X-CSRF-Token": approver_relogin.cookies["asl_csrf_token"]}

    paid_res = client.post(
        f"/api/v1/finance/payouts/{payout_id}/mark-paid",
        headers=approver_headers,
        json={"reference_number": "NEFT-999111"},
    )
    assert paid_res.status_code == 200
    assert paid_res.json()["status"] == "paid"

    # Payout against draft PO or exceeding PO total must be rejected
    from app.models.procurement import PurchaseOrder, PurchaseOrderStatus

    draft_po = PurchaseOrder(
        po_number="PO-90001",
        farmer_id=farmer.id,
        demand_date=date.today(),
        status=PurchaseOrderStatus.DRAFT.value,
        expected_collection_date=date.today(),
        pickup_address="Plot 4, Baramati",
        total_amount=Decimal("500.00"),
    )
    confirmed_po = PurchaseOrder(
        po_number="PO-90002",
        farmer_id=farmer.id,
        demand_date=date.today(),
        status=PurchaseOrderStatus.RECEIVED.value,
        expected_collection_date=date.today(),
        pickup_address="Plot 4, Baramati",
        total_amount=Decimal("500.00"),
    )
    db_session.add_all([draft_po, confirmed_po])
    db_session.commit()

    assert (
        client.post(
            "/api/v1/finance/payouts",
            headers=approver_headers,
            json={
                "farmer_id": str(farmer.id),
                "purchase_order_id": str(draft_po.id),
                "payout_date": date.today().isoformat(),
                "amount": "500.00",
                "payment_method": "bank_transfer",
            },
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/finance/payouts",
            headers=approver_headers,
            json={
                "farmer_id": str(farmer.id),
                "purchase_order_id": str(confirmed_po.id),
                "payout_date": date.today().isoformat(),
                "amount": "600.00",
                "payment_method": "bank_transfer",
            },
        ).status_code
        == 400
    )

    # Double payout must be rejected
    dup_pay = client.post(
        f"/api/v1/finance/payouts/{payout_id}/mark-paid",
        headers=approver_headers,
        json={"reference_number": "NEFT-999112"},
    )
    assert dup_pay.status_code == 400

    ledger_res = client.get(f"/api/v1/finance/farmers/{farmer.id}/ledger")
    assert ledger_res.status_code == 200
    assert len(ledger_res.json()["entries"]) == 1
    assert Decimal(ledger_res.json()["total_debits"]) == Decimal("750.00")

    # Finance option endpoints support search & limit
    cust_opts = client.get("/api/v1/finance/options/customers?search=Green&limit=50")
    assert cust_opts.status_code == 200
    assert len(cust_opts.json()) == 1
    farm_opts = client.get("/api/v1/finance/options/farmers?search=Suresh&limit=50")
    assert farm_opts.status_code == 200
    assert len(farm_opts.json()) == 1
    assert client.get("/api/v1/finance/options/customers?search=NoMatchXYZ").json() == []

    # 5. DB partial unique indexes block concurrent duplicate active invoices/payouts
    import pytest
    from app.models.finance import FarmerPayout, Invoice, InvoiceStatus, PayoutStatus
    from sqlalchemy.exc import IntegrityError

    with pytest.raises(IntegrityError):
        db_session.add(
            Invoice(
                invoice_number="INV-DUP-TEST",
                order_id=order.id,
                customer_id=customer.id,
                invoice_date=date.today(),
                status=InvoiceStatus.ISSUED.value,
                subtotal=Decimal("100.00"),
                total_amount=Decimal("100.00"),
            )
        )
        db_session.flush()
    db_session.rollback()

    db_session.add(
        FarmerPayout(
            payout_number="PAY-PO-ORIG",
            farmer_id=farmer.id,
            purchase_order_id=confirmed_po.id,
            payout_date=date.today(),
            amount=Decimal("250.00"),
            status=PayoutStatus.DRAFT.value,
        )
    )
    db_session.commit()

    with pytest.raises(IntegrityError):
        db_session.add(
            FarmerPayout(
                payout_number="PAY-PO-DUP",
                farmer_id=farmer.id,
                purchase_order_id=confirmed_po.id,
                payout_date=date.today(),
                amount=Decimal("250.00"),
                status=PayoutStatus.DRAFT.value,
            )
        )
        db_session.flush()
    db_session.rollback()


def test_driver_cannot_tamper_with_cod_expected_or_crates_dispatched(
    client: TestClient, db_session: Session
) -> None:
    from app.core.security import UserRole

    ops_csrf = _login_super_admin(client, db_session, "dispatch.mgr@aslfarm.test")
    ops_headers = {"X-CSRF-Token": ops_csrf}

    driver_role = RoleRepository(db_session).get_by_slug(UserRole.DRIVER.value)
    assert driver_role is not None
    driver_user = User(
        full_name="Driver One",
        email="driver.one@aslfarm.test",
        account_category=AccountCategory.DRIVER.value,
        status=AccountStatus.ACTIVE.value,
        email_verified=True,
        password_hash=hash_password("DriverStrong#2026"),
    )
    db_session.add(driver_user)
    db_session.flush()
    db_session.add(UserProfile(user_id=driver_user.id, designation="Driver"))
    RoleRepository(db_session).replace_user_roles(
        driver_user.id, [driver_role.id], assigned_by=None
    )
    db_session.commit()

    route_res = client.post(
        "/api/v1/dispatch/routes",
        headers=ops_headers,
        json={
            "delivery_date": date.today().isoformat(),
            "driver_user_id": str(driver_user.id),
            "driver_name": "Driver One",
            "stops": [
                {
                    "stop_sequence": 1,
                    "contact_name": "Buyer Stop",
                    "contact_phone": "+919844444444",
                    "address_snapshot": "77 Residency Road",
                    "crates_dispatched": 6,
                    "cod_expected_amount": "1500.00",
                }
            ],
        },
    )
    assert route_res.status_code == 201
    route_id = route_res.json()["id"]
    stop_id = route_res.json()["stops"][0]["id"]

    assert (
        client.patch(
            f"/api/v1/dispatch/routes/{route_id}/status",
            headers=ops_headers,
            json={"status": "dispatched"},
        ).status_code
        == 200
    )

    drv_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "driver.one@aslfarm.test", "password": "DriverStrong#2026"},
    )
    assert drv_login.status_code == 200
    drv_headers = {"X-CSRF-Token": drv_login.cookies["asl_csrf_token"]}

    assert (
        client.patch(
            f"/api/v1/dispatch/stops/{stop_id}/status",
            headers=drv_headers,
            json={"status": "delivered", "cod_expected_amount": "0.00"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/dispatch/stops/{stop_id}/status",
            headers=drv_headers,
            json={"status": "delivered", "crates_dispatched": 0},
        ).status_code
        == 403
    )

    ok_stop = client.patch(
        f"/api/v1/dispatch/stops/{stop_id}/status",
        headers=drv_headers,
        json={
            "status": "delivered",
            "recipient_name": "Manager",
            "crates_returned": 5,
            "cod_collected_amount": "1500.00",
        },
    )
    assert ok_stop.status_code == 200
    body = ok_stop.json()
    assert body["crates_dispatched"] == 6
    assert body["crates_returned"] == 5
    assert Decimal(body["cod_expected_amount"]) == Decimal("1500.00")
    assert Decimal(body["cod_collected_amount"]) == Decimal("1500.00")

    # Oversized COD Decimal is rejected with 422 instead of overflowing DB Numeric(14, 2)
    assert (
        client.patch(
            f"/api/v1/dispatch/stops/{stop_id}/status",
            headers=drv_headers,
            json={"status": "delivered", "cod_expected_amount": "999999999999999.00"},
        ).status_code
        == 422
    )
