"""Tests for expanded business, GST, wastage, and payables/receivables reports."""

from datetime import date, timedelta
from decimal import Decimal

import pyotp
from app.cli import bootstrap_super_admin
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.models.customer import Customer, CustomerType
from app.models.farmer import Farmer
from app.models.finance import (
    CustomerPayment,
    FarmerLedgerEntry,
    FarmerPayout,
    GstType,
    Invoice,
    InvoiceItem,
    InvoiceStatus,
    LedgerEntryType,
    PayoutStatus,
)
from app.models.order import Order, OrderStatus
from app.models.procurement import PurchaseOrder, PurchaseOrderStatus
from app.models.product import Product, ProductCategory
from app.models.warehouse import InventoryItem, StockMovement, StockMovementType
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _login_admin(client: TestClient, db: Session) -> None:
    clear_local_rate_limits()
    sync_rbac_registry(db)
    sa = bootstrap_super_admin(
        db,
        full_name="Reports Admin",
        email="reports@aslfarmlink.local",
        mobile_number="+919900002001",
        password="AdminStrongPassword#2026",
    )
    r1 = client.post(
        "/api/v1/auth/login",
        json={"identifier": sa.email, "password": "AdminStrongPassword#2026"},
    )
    assert r1.status_code == 200
    csrf = r1.json()["csrf_token"]
    secret = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf}).json()["secret"]
    r2 = client.post(
        "/api/v1/auth/mfa/activate",
        json={"code": pyotp.TOTP(secret).now()},
        headers={"X-CSRF-Token": csrf},
    )
    assert r2.status_code == 200


def test_expanded_business_reports(client: TestClient, db_session: Session) -> None:
    _login_admin(client, db_session)
    today = date.today()

    customer = Customer(
        customer_code="CUS-88001",
        business_name="Metro Kitchen",
        contact_person_name="Rohan",
        mobile_number="+919888800001",
        customer_type=CustomerType.RESTAURANT.value,
        delivery_address="Pune",
        credit_limit=Decimal("50000.00"),
    )
    farmer = Farmer(
        farmer_code="FRM-88001",
        full_name="Kisan Rao",
        mobile_number="+919888800002",
        village="Baramati",
        district="Pune",
        pickup_address="Plot 5",
    )
    cat = ProductCategory(name="Veg Test", slug="veg-test-reports")
    db_session.add_all([customer, farmer, cat])
    db_session.flush()

    product = Product(
        product_code="PRD-88001",
        name="Tomato",
        hindi_name="टमाटर",
        category_id=cat.id,
        base_unit="kg",
    )
    db_session.add(product)
    db_session.flush()

    order = Order(
        order_number="ORD-88001",
        customer_id=customer.id,
        status=OrderStatus.CONFIRMED.value,
        subtotal_amount=Decimal("1000.00"),
        total_amount=Decimal("1000.00"),
        requested_delivery_date=today,
        delivery_address="Pune",
        payment_method="credit",
    )
    po = PurchaseOrder(
        po_number="PO-88001",
        farmer_id=farmer.id,
        demand_date=today,
        status=PurchaseOrderStatus.RECEIVED.value,
        expected_collection_date=today,
        pickup_address="Plot 5",
        total_amount=Decimal("700.00"),
    )
    inv = Invoice(
        invoice_number="INV-88001",
        customer_id=customer.id,
        invoice_date=today - timedelta(days=40),
        due_date=today - timedelta(days=35),
        status=InvoiceStatus.PARTIALLY_PAID.value,
        gst_type=GstType.INTRA_STATE.value,
        customer_gstin="27AABCU9603R1ZM",
        subtotal=Decimal("1000.00"),
        cgst_amount=Decimal("25.00"),
        sgst_amount=Decimal("25.00"),
        igst_amount=Decimal("0.00"),
        total_tax=Decimal("50.00"),
        total_amount=Decimal("1050.00"),
        amount_paid=Decimal("400.00"),
    )
    db_session.add_all([order, po, inv])
    db_session.flush()

    db_session.add(
        InvoiceItem(
            invoice_id=inv.id,
            product_id=product.id,
            description="Tomato",
            hsn_code="0702",
            quantity=Decimal("20.000"),
            unit="kg",
            unit_price=Decimal("50.00"),
            tax_rate_percent=Decimal("5.0000"),
            taxable_amount=Decimal("1000.00"),
            tax_amount=Decimal("50.00"),
            line_total=Decimal("1050.00"),
        )
    )
    db_session.add(
        CustomerPayment(
            invoice_id=inv.id,
            customer_id=customer.id,
            payment_date=today,
            amount=Decimal("400.00"),
        )
    )
    db_session.add(
        FarmerPayout(
            payout_number="PAY-88001",
            farmer_id=farmer.id,
            payout_date=today,
            amount=Decimal("300.00"),
            status=PayoutStatus.PAID.value,
        )
    )
    db_session.add_all(
        [
            FarmerLedgerEntry(
                farmer_id=farmer.id,
                entry_type=LedgerEntryType.CREDIT_PURCHASE.value,
                amount=Decimal("700.00"),
                description="PO-88001",
            ),
            FarmerLedgerEntry(
                farmer_id=farmer.id,
                entry_type=LedgerEntryType.DEBIT_PAYOUT.value,
                amount=Decimal("300.00"),
                description="PAY-88001",
            ),
        ]
    )
    stock = InventoryItem(product_id=product.id, unit="kg", quantity_on_hand=Decimal("50.000"))
    db_session.add(stock)
    db_session.flush()
    db_session.add(
        StockMovement(
            inventory_item_id=stock.id,
            product_id=product.id,
            movement_type=StockMovementType.WASTAGE.value,
            quantity=Decimal("3.500"),
            unit="kg",
            reason="Spoiled",
        )
    )
    db_session.commit()

    start_s = (today - timedelta(days=60)).isoformat()
    end_s = (today + timedelta(days=1)).isoformat()

    # P&L
    pnl = client.get(f"/api/v1/reports/pnl?start_date={start_s}&end_date={end_s}")
    assert pnl.status_code == 200, pnl.text
    p = pnl.json()
    assert Decimal(p["order_revenue"]) == Decimal("1000.00")
    assert Decimal(p["procurement_cost"]) == Decimal("700.00")
    assert Decimal(p["gross_margin_amount"]) == Decimal("300.00")
    assert Decimal(p["gross_margin_percent"]) == Decimal("30.00")
    assert Decimal(p["collections_received"]) == Decimal("400.00")
    assert Decimal(p["farmer_payouts_paid"]) == Decimal("300.00")

    # GST Register
    gst = client.get(f"/api/v1/reports/gst-register?start_date={start_s}&end_date={end_s}")
    assert gst.status_code == 200, gst.text
    g = gst.json()
    assert g["invoice_count"] == 1
    assert Decimal(g["tax_total"]) == Decimal("50.00")
    assert g["hsn_summary"][0]["hsn_code"] == "0702"

    # Wastage
    wst = client.get(f"/api/v1/reports/wastage?start_date={start_s}&end_date={end_s}")
    assert wst.status_code == 200, wst.text
    assert Decimal(wst.json()["by_product"][0]["wastage_quantity"]) == Decimal("3.500")

    # Receivables & Payables
    aging = client.get("/api/v1/reports/payables-receivables")
    assert aging.status_code == 200, aging.text
    a = aging.json()
    assert Decimal(a["total_receivables"]) == Decimal("650.00")
    assert Decimal(a["overdue_receivables"]) == Decimal("650.00")
    assert Decimal(a["total_farmer_payables"]) == Decimal("400.00")
