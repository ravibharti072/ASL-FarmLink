"""Quality claims, returns, and GST credit note models."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, String, Text
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    MONEY_NUMERIC,
    QUANTITY_NUMERIC,
    RATE_NUMERIC,
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class ClaimType(StrEnum):
    """Types of customer returns and quality claims."""

    SHORT_SUPPLY = "short_supply"
    DAMAGED = "damaged"
    SPOILED = "spoiled"
    WRONG_ITEM = "wrong_item"
    CRATE_DISPUTE = "crate_dispute"
    OTHER = "other"


class ClaimStatus(StrEnum):
    """Lifecycle status of a quality claim."""

    OPEN = "open"
    UNDER_REVIEW = "under_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    RESOLVED = "resolved"


class QualityClaim(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Customer return, shortage, or quality claim linked to an order/invoice."""

    __tablename__ = "quality_claims"
    __table_args__ = (
        CheckConstraint("claimed_amount >= 0", name="ck_quality_claims_claimed_non_negative"),
        CheckConstraint("approved_amount >= 0", name="ck_quality_claims_approved_non_negative"),
        CheckConstraint(
            "claim_type IN ('short_supply', 'damaged', 'spoiled', "
            "'wrong_item', 'crate_dispute', 'other')",
            name="ck_quality_claims_type_valid",
        ),
        CheckConstraint(
            "status IN ('open', 'under_review', 'approved', 'rejected', 'resolved')",
            name="ck_quality_claims_status_valid",
        ),
    )

    claim_number: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("customers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    invoice_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("invoices.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("products.id", ondelete="SET NULL"),
        nullable=True,
    )
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("farmers.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    claim_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=ClaimStatus.OPEN.value, index=True
    )
    claimed_quantity: Mapped[Decimal | None] = mapped_column(QUANTITY_NUMERIC, nullable=True)
    unit: Mapped[str | None] = mapped_column(String(24), nullable=True)
    claimed_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    approved_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    resolution_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CreditNote(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable GST credit note issued against an existing customer invoice."""

    __tablename__ = "credit_notes"
    __table_args__ = (
        CheckConstraint("taxable_amount > 0", name="ck_credit_notes_taxable_positive"),
        CheckConstraint("total_amount > 0", name="ck_credit_notes_total_positive"),
    )

    credit_note_number: Mapped[str] = mapped_column(
        String(32), unique=True, nullable=False, index=True
    )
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
    claim_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("quality_claims.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    credit_note_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    gst_type: Mapped[str] = mapped_column(String(24), nullable=False)
    taxable_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    tax_rate_percent: Mapped[Decimal] = mapped_column(
        RATE_NUMERIC, nullable=False, default=Decimal("0.0000")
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
    total_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    issued_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
