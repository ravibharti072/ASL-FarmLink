"""Tests for dependency-free A4 GST Tax Invoice PDF generation and download endpoint."""

from datetime import date
from decimal import Decimal

import pyotp
from app.cli import bootstrap_super_admin
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.models.customer import Customer, CustomerType
from app.models.finance import GstType, Invoice, InvoiceItem, InvoiceStatus
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _login_admin(client: TestClient, db: Session) -> None:
    clear_local_rate_limits()
    sync_rbac_registry(db)
    sa = bootstrap_super_admin(
        db,
        full_name="PDF Admin",
        email="pdfadmin@aslfarmlink.local",
        mobile_number="+919900004001",
        password="AdminStrongPassword#2026",
    )
    r1 = client.post(
        "/api/v1/auth/login",
        json={"identifier": sa.email, "password": "AdminStrongPassword#2026"},
    )
    csrf = r1.json()["csrf_token"]
    secret = client.post("/api/v1/auth/mfa/setup", headers={"X-CSRF-Token": csrf}).json()["secret"]
    r2 = client.post(
        "/api/v1/auth/mfa/activate",
        json={"code": pyotp.TOTP(secret).now()},
        headers={"X-CSRF-Token": csrf},
    )
    assert r2.status_code == 200


def test_download_gst_invoice_pdf(client: TestClient, db_session: Session) -> None:
    _login_admin(client, db_session)
    customer = Customer(
        customer_code="CUS-66001",
        business_name="Sunrise Hotels",
        contact_person_name="Kabir",
        mobile_number="+919866000001",
        customer_type=CustomerType.HOTEL.value,
        delivery_address="FC Road, Pune",
        gstin="27AABCU9603R1ZM",
    )
    db_session.add(customer)
    db_session.flush()

    inv = Invoice(
        invoice_number="INV-66001",
        customer_id=customer.id,
        invoice_date=date(2026, 12, 27),
        due_date=date(2027, 1, 3),
        status=InvoiceStatus.ISSUED.value,
        gst_type=GstType.INTRA_STATE.value,
        customer_gstin="27AABCU9603R1ZM",
        subtotal=Decimal("500.00"),
        cgst_amount=Decimal("12.50"),
        sgst_amount=Decimal("12.50"),
        total_tax=Decimal("25.00"),
        total_amount=Decimal("525.00"),
        notes="Deliver before 7 AM",
    )
    db_session.add(inv)
    db_session.flush()
    db_session.add(
        InvoiceItem(
            invoice_id=inv.id,
            description="Fresh Tomatoes (Grade A)",
            hsn_code="0702",
            quantity=Decimal("10.000"),
            unit="kg",
            unit_price=Decimal("50.00"),
            tax_rate_percent=Decimal("5.0000"),
            taxable_amount=Decimal("500.00"),
            tax_amount=Decimal("25.00"),
            line_total=Decimal("525.00"),
        )
    )
    db_session.commit()

    resp = client.get(f"/api/v1/finance/invoices/{inv.id}/pdf")
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "application/pdf"
    assert "INV-66001.pdf" in resp.headers["content-disposition"]
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.content.startswith(b"%PDF-1.4")
    assert b"INV-66001" in resp.content
    assert b"Sunrise Hotels" in resp.content
    assert b"525.00" in resp.content
    assert resp.content.rstrip().endswith(b"%%EOF")
