"""Pydantic schemas for invoicing, GST billing, customer payments, and farmer payouts."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

GstTypeLiteral = Literal["intra_state", "inter_state", "exempt"]
PaymentMethodLiteral = Literal["cash", "upi", "bank_transfer", "cheque", "card"]


class FinanceSummaryResponse(BaseModel):
    total_invoiced: Decimal
    total_collected: Decimal
    total_receivable: Decimal
    open_invoices_count: int
    total_farmer_payouts_paid: Decimal
    pending_farmer_payouts_amount: Decimal


class InvoiceItemCreateRequest(BaseModel):
    product_id: UUID | None = None
    description: str = Field(..., min_length=1, max_length=200)
    hsn_code: str | None = Field(default=None, max_length=24)
    quantity: Decimal = Field(..., gt=Decimal("0"), max_digits=12, decimal_places=3)
    unit: str = Field(..., min_length=1, max_length=24)
    unit_price: Decimal = Field(..., ge=Decimal("0"), max_digits=14, decimal_places=2)
    tax_rate_percent: Decimal = Field(
        default=Decimal("0"), ge=Decimal("0"), le=Decimal("100"), max_digits=10, decimal_places=4
    )


class InvoiceCreateRequest(BaseModel):
    customer_id: UUID
    order_id: UUID | None = None
    invoice_date: date
    due_date: date | None = None
    gst_type: GstTypeLiteral = "intra_state"
    customer_gstin: str | None = Field(default=None, max_length=32)
    notes: str | None = Field(default=None, max_length=500)
    items: list[InvoiceItemCreateRequest] = Field(..., min_length=1, max_length=200)


class InvoiceItemResponse(BaseModel):
    id: UUID
    product_id: UUID | None
    description: str
    hsn_code: str | None
    quantity: Decimal
    unit: str
    unit_price: Decimal
    tax_rate_percent: Decimal
    taxable_amount: Decimal
    tax_amount: Decimal
    line_total: Decimal


class CustomerPaymentCreateRequest(BaseModel):
    payment_date: date
    amount: Decimal = Field(..., gt=Decimal("0"), max_digits=14, decimal_places=2)
    payment_method: PaymentMethodLiteral = "bank_transfer"
    reference_number: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=500)


class CustomerPaymentResponse(BaseModel):
    id: UUID
    invoice_id: UUID
    customer_id: UUID
    payment_date: date
    amount: Decimal
    payment_method: str
    reference_number: str | None
    notes: str | None
    created_at: datetime


class InvoiceResponse(BaseModel):
    id: UUID
    invoice_number: str
    order_id: UUID | None
    customer_id: UUID
    customer_name: str
    invoice_date: date
    due_date: date | None
    status: str
    gst_type: str
    customer_gstin: str | None
    subtotal: Decimal
    cgst_amount: Decimal
    sgst_amount: Decimal
    igst_amount: Decimal
    total_tax: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    balance_due: Decimal
    notes: str | None
    items: list[InvoiceItemResponse] = Field(default_factory=list)
    payments: list[CustomerPaymentResponse] = Field(default_factory=list)
    created_at: datetime


class FarmerPayoutCreateRequest(BaseModel):
    farmer_id: UUID
    purchase_order_id: UUID | None = None
    payout_date: date
    amount: Decimal = Field(..., gt=Decimal("0"), max_digits=14, decimal_places=2)
    payment_method: Literal["bank_transfer", "upi", "cash", "cheque"] = "bank_transfer"
    reference_number: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=500)


class FarmerPayoutMarkPaidRequest(BaseModel):
    reference_number: str | None = Field(default=None, max_length=100)
    notes: str | None = Field(default=None, max_length=500)


class FarmerPayoutResponse(BaseModel):
    id: UUID
    payout_number: str
    farmer_id: UUID
    farmer_name: str
    farmer_code: str
    purchase_order_id: UUID | None
    payout_date: date
    amount: Decimal
    payment_method: str
    status: str
    reference_number: str | None
    notes: str | None
    paid_at: datetime | None
    created_at: datetime


class FarmerLedgerEntryResponse(BaseModel):
    id: UUID
    farmer_id: UUID
    entry_type: str
    amount: Decimal
    reference_type: str | None
    reference_id: str | None
    description: str
    created_at: datetime


class FarmerLedgerResponse(BaseModel):
    farmer_id: UUID
    farmer_name: str
    total_credits: Decimal
    total_debits: Decimal
    net_balance_payable: Decimal
    entries: list[FarmerLedgerEntryResponse] = Field(default_factory=list)
