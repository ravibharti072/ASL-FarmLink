"""Tests for quality claims, optional farmer ledger deductions, and GST credit notes."""

from datetime import date
from decimal import Decimal

import pyotp
from app.cli import bootstrap_super_admin
from app.core.permissions import sync_rbac_registry
from app.core.rate_limit import clear_local_rate_limits
from app.models.customer import Customer, CustomerType
from app.models.farmer import Farmer
from app.models.finance import FarmerLedgerEntry, GstType, Invoice, InvoiceStatus, LedgerEntryType
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session


def _login_admin(client: TestClient, db: Session) -> str:
    clear_local_rate_limits()
    sync_rbac_registry(db)
    sa = bootstrap_super_admin(
        db,
        full_name="Claims Admin",
        email="claims@aslfarmlink.local",
        mobile_number="+919900003001",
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
    return client.cookies.get("asl_csrf_token") or csrf


def test_claim_resolve_farmer_debit_and_gst_credit_note(
    client: TestClient, db_session: Session
) -> None:
    csrf = _login_admin(client, db_session)
    customer = Customer(
        customer_code="CUS-77001",
        business_name="Cafe Fresh",
        contact_person_name="Neha",
        mobile_number="+919877000011",
        customer_type=CustomerType.CAFE.value,
        delivery_address="Pune",
    )
    farmer = Farmer(
        farmer_code="FRM-77001",
        full_name="Suresh",
        mobile_number="+919877000012",
        village="Junnar",
        district="Pune",
        pickup_address="Farm 1",
    )
    db_session.add_all([customer, farmer])
    db_session.flush()

    inv = Invoice(
        invoice_number="INV-77001",
        customer_id=customer.id,
        invoice_date=date(2026, 12, 27),
        status=InvoiceStatus.ISSUED.value,
        gst_type=GstType.INTRA_STATE.value,
        subtotal=Decimal("1000.00"),
        cgst_amount=Decimal("25.00"),
        sgst_amount=Decimal("25.00"),
        total_tax=Decimal("50.00"),
        total_amount=Decimal("1050.00"),
    )
    db_session.add(inv)
    db_session.commit()

    # 1. Create and approve claim with farmer deduction (idempotent)
    c_resp = client.post(
        "/api/v1/claims",
        json={
            "customer_id": str(customer.id),
            "invoice_id": str(inv.id),
            "farmer_id": str(farmer.id),
            "claim_type": "spoiled",
            "claimed_amount": "200.00",
            "description": "Spoiled tomatoes on arrival",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert c_resp.status_code == 201, c_resp.text
    claim_id = c_resp.json()["id"]

    res1 = client.post(
        f"/api/v1/claims/{claim_id}/resolve",
        json={
            "status": "approved",
            "approved_amount": "150.00",
            "resolution_notes": "Verified photo",
            "deduct_from_farmer_ledger": True,
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert res1.status_code == 200
    assert Decimal(res1.json()["approved_amount"]) == Decimal("150.00")

    # Resolving again must NOT double-debit the farmer
    client.post(
        f"/api/v1/claims/{claim_id}/resolve",
        json={
            "status": "resolved",
            "approved_amount": "150.00",
            "deduct_from_farmer_ledger": True,
        },
        headers={"X-CSRF-Token": csrf},
    )
    debits = list(
        db_session.scalars(
            select(FarmerLedgerEntry).where(
                FarmerLedgerEntry.farmer_id == farmer.id,
                FarmerLedgerEntry.entry_type == LedgerEntryType.DEBIT_ADJUSTMENT.value,
            )
        ).all()
    )
    assert len(debits) == 1
    assert debits[0].amount == Decimal("150.00")

    # 2. Issue intra-state GST credit note (CGST + SGST split)
    cn = client.post(
        "/api/v1/claims/credit-notes",
        json={
            "invoice_id": str(inv.id),
            "claim_id": claim_id,
            "taxable_amount": "200.00",
            "tax_rate_percent": "5",
            "reason": "Spoiled produce credit",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert cn.status_code == 201, cn.text
    data = cn.json()
    assert Decimal(data["cgst_amount"]) == Decimal("5.00")
    assert Decimal(data["sgst_amount"]) == Decimal("5.00")
    assert Decimal(data["total_amount"]) == Decimal("210.00")

    # 3. Over-credit guard must fail with 400
    too_much = client.post(
        "/api/v1/claims/credit-notes",
        json={
            "invoice_id": str(inv.id),
            "taxable_amount": "900.00",
            "tax_rate_percent": "0",
            "reason": "Too large",
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert too_much.status_code == 400
