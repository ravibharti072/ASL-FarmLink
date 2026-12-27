"""Pydantic schemas for expanded business, GST, wastage, and ledger reports."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class PnLReportResponse(BaseModel):
    start_date: date
    end_date: date
    order_count: int
    po_count: int
    invoice_count: int
    order_revenue: Decimal
    invoiced_subtotal: Decimal
    invoiced_tax: Decimal
    invoiced_total: Decimal
    procurement_cost: Decimal
    gross_margin_amount: Decimal
    gross_margin_percent: Decimal
    collections_received: Decimal
    farmer_payouts_paid: Decimal


class WastageProductSummary(BaseModel):
    product_id: UUID
    product_code: str
    product_name: str
    unit: str
    wastage_quantity: Decimal
    qc_reject_quantity: Decimal
    total_loss_quantity: Decimal
    event_count: int


class WastageEventRow(BaseModel):
    id: UUID
    created_at: datetime
    product_code: str
    product_name: str
    movement_type: str
    quantity: Decimal
    unit: str
    reason: str | None = None


class WastageReportResponse(BaseModel):
    start_date: date
    end_date: date
    total_events: int
    by_product: list[WastageProductSummary]
    events: list[WastageEventRow]


class GstRegisterRow(BaseModel):
    invoice_id: UUID
    invoice_number: str
    invoice_date: date
    customer_code: str
    customer_name: str
    customer_gstin: str | None = None
    gst_type: str
    hsn_codes: str
    subtotal: Decimal
    cgst_amount: Decimal
    sgst_amount: Decimal
    igst_amount: Decimal
    total_tax: Decimal
    total_amount: Decimal
    amount_paid: Decimal
    balance_due: Decimal
    status: str


class GstHsnSummaryRow(BaseModel):
    hsn_code: str
    tax_rate_percent: Decimal
    total_quantity: Decimal
    taxable_amount: Decimal
    tax_amount: Decimal
    line_total: Decimal


class GstRegisterResponse(BaseModel):
    start_date: date
    end_date: date
    invoice_count: int
    subtotal_total: Decimal
    cgst_total: Decimal
    sgst_total: Decimal
    igst_total: Decimal
    tax_total: Decimal
    invoice_total: Decimal
    invoices: list[GstRegisterRow]
    hsn_summary: list[GstHsnSummaryRow]


class CustomerReceivableRow(BaseModel):
    customer_id: UUID
    customer_code: str
    customer_name: str
    credit_limit: Decimal
    unpaid_invoices: int
    current_amount: Decimal
    days_1_30: Decimal
    days_31_60: Decimal
    days_60_plus: Decimal
    total_balance_due: Decimal


class FarmerPayableRow(BaseModel):
    farmer_id: UUID
    farmer_code: str
    farmer_name: str
    total_credited: Decimal
    total_paid: Decimal
    net_payable: Decimal


class PayablesReceivablesResponse(BaseModel):
    as_of_date: date
    total_receivables: Decimal
    overdue_receivables: Decimal
    total_farmer_payables: Decimal
    receivables: list[CustomerReceivableRow]
    payables: list[FarmerPayableRow]
