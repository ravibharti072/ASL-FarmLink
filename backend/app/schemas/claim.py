"""Pydantic schemas for quality claims, returns, and GST credit notes."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.claim import ClaimStatus, ClaimType


class ClaimCreateRequest(BaseModel):
    customer_id: UUID
    order_id: UUID | None = None
    invoice_id: UUID | None = None
    product_id: UUID | None = None
    farmer_id: UUID | None = None
    claim_type: ClaimType
    claimed_quantity: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=3)
    unit: str | None = Field(default=None, max_length=24)
    claimed_amount: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=14, decimal_places=2)
    description: str = Field(..., min_length=3, max_length=1000)


class ClaimResolveRequest(BaseModel):
    status: ClaimStatus
    approved_amount: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=14, decimal_places=2)
    resolution_notes: str | None = Field(default=None, max_length=1000)
    deduct_from_farmer_ledger: bool = False


class ClaimResponse(BaseModel):
    id: UUID
    claim_number: str
    customer_id: UUID
    customer_name: str
    order_id: UUID | None = None
    invoice_id: UUID | None = None
    invoice_number: str | None = None
    product_id: UUID | None = None
    product_name: str | None = None
    farmer_id: UUID | None = None
    farmer_name: str | None = None
    claim_type: str
    status: str
    claimed_quantity: Decimal | None = None
    unit: str | None = None
    claimed_amount: Decimal
    approved_amount: Decimal
    description: str
    resolution_notes: str | None = None
    resolved_at: datetime | None = None
    created_at: datetime


class CreditNoteCreateRequest(BaseModel):
    invoice_id: UUID
    claim_id: UUID | None = None
    credit_note_date: date | None = None
    taxable_amount: Decimal = Field(..., gt=0, max_digits=14, decimal_places=2)
    tax_rate_percent: Decimal = Field(
        default=Decimal("0.0000"), ge=0, le=100, max_digits=7, decimal_places=4
    )
    reason: str = Field(..., min_length=3, max_length=500)


class CreditNoteResponse(BaseModel):
    id: UUID
    credit_note_number: str
    invoice_id: UUID
    invoice_number: str
    customer_id: UUID
    customer_name: str
    claim_id: UUID | None = None
    credit_note_date: date
    gst_type: str
    taxable_amount: Decimal
    tax_rate_percent: Decimal
    cgst_amount: Decimal
    sgst_amount: Decimal
    igst_amount: Decimal
    total_tax: Decimal
    total_amount: Decimal
    reason: str
    created_at: datetime


class ClaimsSummaryResponse(BaseModel):
    open_claims: int
    approved_claims: int
    credit_note_count: int
    total_credited_amount: Decimal
