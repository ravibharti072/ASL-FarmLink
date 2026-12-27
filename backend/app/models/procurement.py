"""Demand Consolidation and Farmer Procurement (MVP) SQLAlchemy models."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    MONEY_NUMERIC,
    QUANTITY_NUMERIC,
    Base,
    ImmutableAuditMixin,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)
from app.models.farmer import Farmer, FarmerProduceAvailability
from app.models.product import Product


class PurchaseOrderStatus(StrEnum):
    """Purchase order lifecycle statuses."""

    DRAFT = "draft"
    AWAITING_CONFIRMATION = "awaiting_confirmation"
    CONFIRMED = "confirmed"
    PARTIALLY_CONFIRMED = "partially_confirmed"
    READY_FOR_COLLECTION = "ready_for_collection"
    RECEIVED = "received"
    CANCELLED = "cancelled"


class FarmerResponseStatus(StrEnum):
    """Farmer confirmation response statuses."""

    AWAITING_RESPONSE = "awaiting_response"
    ACCEPTED = "accepted"
    PARTIALLY_ACCEPTED = "partially_accepted"
    REJECTED = "rejected"


class ProcurementDemandAdjustment(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Authorized staff manual adjustment to consolidated daily product demand."""

    __tablename__ = "procurement_demand_adjustments"
    __table_args__ = (
        UniqueConstraint("target_date", "product_id", name="uq_demand_adjustment_date_product"),
    )

    target_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    adjusted_quantity: Mapped[Decimal] = mapped_column(QUANTITY_NUMERIC, nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    adjusted_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    product: Mapped[Product] = relationship()


class PurchaseOrder(Base, UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin):
    """Farmer purchase order generated from consolidated demand or manual procurement."""

    __tablename__ = "purchase_orders"

    po_number: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    farmer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("farmers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    demand_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=PurchaseOrderStatus.DRAFT.value, index=True
    )
    farmer_response: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=FarmerResponseStatus.AWAITING_RESPONSE.value,
        index=True,
    )
    response_notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expected_collection_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    expected_collection_time: Mapped[str | None] = mapped_column(String(64), nullable=True)
    pickup_address: Mapped[str] = mapped_column(String(500), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    is_manual_stock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    excess_purchase_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    margin_warning: Mapped[str | None] = mapped_column(String(500), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    farmer: Mapped[Farmer] = relationship()
    items: Mapped[list["PurchaseOrderItem"]] = relationship(
        back_populates="purchase_order", cascade="all, delete-orphan"
    )
    status_history: Mapped[list["PurchaseOrderStatusHistory"]] = relationship(
        back_populates="purchase_order", cascade="all, delete-orphan"
    )


class PurchaseOrderItem(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Line item belonging to a farmer purchase order."""

    __tablename__ = "purchase_order_items"

    purchase_order_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("purchase_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    availability_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("farmer_produce_availabilities.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    product_code_snapshot: Mapped[str] = mapped_column(String(24), nullable=False)
    product_name_snapshot: Mapped[str] = mapped_column(String(150), nullable=False)
    hindi_name_snapshot: Mapped[str] = mapped_column(String(150), nullable=False)
    unit: Mapped[str] = mapped_column(String(24), nullable=False)
    required_quantity: Mapped[Decimal] = mapped_column(QUANTITY_NUMERIC, nullable=False)
    confirmed_quantity: Mapped[Decimal | None] = mapped_column(QUANTITY_NUMERIC, nullable=True)
    agreed_purchase_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    line_total: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)

    purchase_order: Mapped[PurchaseOrder] = relationship(back_populates="items")
    product: Mapped[Product] = relationship()
    availability: Mapped[FarmerProduceAvailability | None] = relationship()


class PurchaseOrderStatusHistory(Base, UUIDPrimaryKeyMixin, ImmutableAuditMixin):
    """Immutable audit trail of purchase order status transitions."""

    __tablename__ = "purchase_order_status_history"

    purchase_order_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("purchase_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    from_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    to_status: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    changed_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    purchase_order: Mapped[PurchaseOrder] = relationship(back_populates="status_history")
