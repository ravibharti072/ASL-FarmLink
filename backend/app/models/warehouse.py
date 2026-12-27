"""Warehouse inventory items and immutable stock movement ledger models."""

import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    QUANTITY_NUMERIC,
    Base,
    ImmutableAuditMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class StockMovementType(StrEnum):
    """Types of inventory stock movements."""

    INTAKE = "intake"
    DISPATCH = "dispatch"
    WASTAGE = "wastage"
    ADJUSTMENT_IN = "adjustment_in"
    ADJUSTMENT_OUT = "adjustment_out"
    QC_REJECT = "qc_reject"


class InventoryItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Current warehouse stock balance per product and unit."""

    __tablename__ = "inventory_items"
    __table_args__ = (
        UniqueConstraint("product_id", "unit", name="uq_inventory_product_unit"),
        CheckConstraint("quantity_on_hand >= 0", name="qty_non_negative"),
        CheckConstraint("reserved_quantity >= 0", name="reserved_non_negative"),
        CheckConstraint("reserved_quantity <= quantity_on_hand", name="reserved_lte_on_hand"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    unit: Mapped[str] = mapped_column(String(24), nullable=False)
    quantity_on_hand: Mapped[Decimal] = mapped_column(
        QUANTITY_NUMERIC, nullable=False, default=Decimal("0.000")
    )
    reserved_quantity: Mapped[Decimal] = mapped_column(
        QUANTITY_NUMERIC, nullable=False, default=Decimal("0.000")
    )
    reorder_level: Mapped[Decimal] = mapped_column(
        QUANTITY_NUMERIC, nullable=False, default=Decimal("0.000")
    )
    quality_grade: Mapped[str] = mapped_column(String(16), nullable=False, default="A")
    warehouse_location: Mapped[str | None] = mapped_column(String(120), nullable=True)
    last_received_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class StockMovement(UUIDPrimaryKeyMixin, ImmutableAuditMixin, Base):
    """Immutable ledger of every warehouse stock change."""

    __tablename__ = "stock_movements"
    __table_args__ = (CheckConstraint("quantity > 0", name="qty_positive"),)

    inventory_item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("inventory_items.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    movement_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    quantity: Mapped[Decimal] = mapped_column(QUANTITY_NUMERIC, nullable=False)
    unit: Mapped[str] = mapped_column(String(24), nullable=False)
    reference_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    reference_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    performed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
