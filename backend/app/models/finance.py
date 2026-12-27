"""Invoicing, GST billing, customer payments, farmer payouts, and immutable ledger models."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text, text
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    MONEY_NUMERIC,
    QUANTITY_NUMERIC,
    RATE_NUMERIC,
    Base,
    ImmutableAuditMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class InvoiceStatus(StrEnum):
    """Lifecycle status of a customer invoice."""

    DRAFT = "draft"
    ISSUED = "issued"
    PARTIALLY_PAID = "partially_paid"
    PAID = "paid"
    CANCELLED = "cancelled"


class GstType(StrEnum):
    """GST taxation mode."""

    INTRA_STATE = "intra_state"
    INTER_STATE = "inter_state"
    EXEMPT = "exempt"


class PayoutStatus(StrEnum):
    """Lifecycle status of a farmer payout."""

    DRAFT = "draft"
    APPROVED = "approved"
    PAID = "paid"
    CANCELLED = "cancelled"


class LedgerEntryType(StrEnum):
    """Immutable farmer ledger entry types."""

    CREDIT_PURCHASE = "credit_purchase"
    DEBIT_PAYOUT = "debit_payout"
    CREDIT_ADJUSTMENT = "credit_adjustment"
    DEBIT_ADJUSTMENT = "debit_adjustment"


class Invoice(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Customer GST invoice header."""

    __tablename__ = "invoices"
    __table_args__ = (
        CheckConstraint("total_amount >= 0", name="total_non_negative"),
        CheckConstraint("amount_paid >= 0", name="paid_non_negative"),
        CheckConstraint("amount_paid <= total_amount", name="paid_lte_total"),
        Index(
            "uq_invoices_active_order_id",
            "order_id",
            unique=True,
            postgresql_where=text("order_id IS NOT NULL AND status <> 'cancelled'"),
            sqlite_where=text("order_id IS NOT NULL AND status <> 'cancelled'"),
        ),
    )

    invoice_number: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("customers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    invoice_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=InvoiceStatus.ISSUED.value, index=True
    )
    gst_type: Mapped[str] = mapped_column(
        String(24), nullable=False, default=GstType.INTRA_STATE.value
    )
    customer_gstin: Mapped[str | None] = mapped_column(String(32), nullable=True)
    subtotal: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    cgst_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    sgst_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    igst_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    total_tax: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    total_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    amount_paid: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    items: Mapped[list["InvoiceItem"]] = relationship(
        back_populates="invoice",
        cascade="all, delete-orphan",
    )
    payments: Mapped[list["CustomerPayment"]] = relationship(
        back_populates="invoice",
        passive_deletes=True,
    )


class InvoiceItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Line item inside a customer GST invoice."""

    __tablename__ = "invoice_items"

    invoice_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("invoices.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("products.id", ondelete="SET NULL"),
        nullable=True,
    )
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    hsn_code: Mapped[str | None] = mapped_column(String(24), nullable=True)
    quantity: Mapped[Decimal] = mapped_column(QUANTITY_NUMERIC, nullable=False)
    unit: Mapped[str] = mapped_column(String(24), nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    tax_rate_percent: Mapped[Decimal] = mapped_column(
        RATE_NUMERIC, nullable=False, default=Decimal("0.0000")
    )
    taxable_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    tax_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    line_total: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)

    invoice: Mapped[Invoice] = relationship(back_populates="items")


class CustomerPayment(UUIDPrimaryKeyMixin, ImmutableAuditMixin, Base):
    """Immutable payment receipt recorded against a customer invoice."""

    __tablename__ = "customer_payments"
    __table_args__ = (CheckConstraint("amount > 0", name="amount_positive"),)

    invoice_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("invoices.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("customers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    payment_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(32), nullable=False, default="bank_transfer")
    reference_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    recorded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    invoice: Mapped[Invoice] = relationship(back_populates="payments")


class FarmerPayout(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Payout record to settle farmer procurement balances."""

    __tablename__ = "farmer_payouts"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        Index(
            "uq_farmer_payouts_active_po_id",
            "purchase_order_id",
            unique=True,
            postgresql_where=text("purchase_order_id IS NOT NULL AND status <> 'cancelled'"),
            sqlite_where=text("purchase_order_id IS NOT NULL AND status <> 'cancelled'"),
        ),
    )

    payout_number: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    farmer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("farmers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    purchase_order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("purchase_orders.id", ondelete="SET NULL"),
        nullable=True,
    )
    payout_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(32), nullable=False, default="bank_transfer")
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=PayoutStatus.DRAFT.value, index=True
    )
    reference_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    paid_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FarmerLedgerEntry(UUIDPrimaryKeyMixin, ImmutableAuditMixin, Base):
    """Immutable double-entry-style credit/debit ledger for farmer accounts."""

    __tablename__ = "farmer_ledger_entries"
    __table_args__ = (CheckConstraint("amount > 0", name="amount_positive"),)

    farmer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("farmers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    entry_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    reference_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    reference_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
