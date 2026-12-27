"""Packaging materials master and holder-based immutable movement ledger models."""

import uuid
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, String, Text
from sqlalchemy import Uuid as UUID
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


class PackingMode(StrEnum):
    """Default operational mode for packing customer orders."""

    FARM = "farm"
    CENTRAL_STORE = "central_store"


class PackagingMaterialType(StrEnum):
    """Whether a packaging material is returned for reuse or consumed once."""

    RETURNABLE = "returnable"
    CONSUMABLE = "consumable"


class PackagingUnit(StrEnum):
    """Supported units for packaging material quantities."""

    PIECE = "piece"
    BUNDLE = "bundle"
    ROLL = "roll"
    KG = "kg"


class HolderType(StrEnum):
    """Entity type holding packaging material at any point in the supply chain."""

    WAREHOUSE = "warehouse"
    FARMER = "farmer"
    DRIVER = "driver"
    CUSTOMER = "customer"
    EXTERNAL = "external"


class PackagingMovementType(StrEnum):
    """Immutable movement types for the packaging holder ledger."""

    PURCHASE_IN = "purchase_in"
    ISSUE = "issue"
    RETURN = "return"
    CONSUME = "consume"
    DAMAGED = "damaged"
    LOST = "lost"
    ADJUSTMENT_IN = "adjustment_in"
    ADJUSTMENT_OUT = "adjustment_out"


class PackagingMaterial(Base, UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin):
    """Master catalog for crates, boxes, pouches, trays, stickers, and tape."""

    __tablename__ = "packaging_materials"
    __table_args__ = (
        CheckConstraint("stock_on_hand >= 0", name="stock_non_negative"),
        CheckConstraint("reorder_level >= 0", name="reorder_non_negative"),
        CheckConstraint("unit_cost >= 0", name="unit_cost_non_negative"),
        CheckConstraint(
            "default_capacity_qty IS NULL OR default_capacity_qty > 0",
            name="capacity_positive",
        ),
    )

    material_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False, index=True)
    hindi_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    material_type: Mapped[str] = mapped_column(
        String(24), nullable=False, default=PackagingMaterialType.RETURNABLE.value, index=True
    )
    unit: Mapped[str] = mapped_column(
        String(24), nullable=False, default=PackagingUnit.PIECE.value
    )
    stock_on_hand: Mapped[Decimal] = mapped_column(
        QUANTITY_NUMERIC, nullable=False, default=Decimal("0.000")
    )
    reorder_level: Mapped[Decimal] = mapped_column(
        QUANTITY_NUMERIC, nullable=False, default=Decimal("0.000")
    )
    unit_cost: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    default_capacity_qty: Mapped[Decimal | None] = mapped_column(
        QUANTITY_NUMERIC, nullable=True
    )
    capacity_unit: Mapped[str | None] = mapped_column(String(24), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)

    movements: Mapped[list["PackagingMovement"]] = relationship(
        back_populates="material",
        passive_deletes=True,
    )


class PackagingMovement(Base, UUIDPrimaryKeyMixin, ImmutableAuditMixin):
    """Immutable holder-to-holder ledger of every packaging material movement."""

    __tablename__ = "packaging_movements"
    __table_args__ = (CheckConstraint("quantity > 0", name="qty_positive"),)

    material_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("packaging_materials.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    movement_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    quantity: Mapped[Decimal] = mapped_column(QUANTITY_NUMERIC, nullable=False)
    unit: Mapped[str] = mapped_column(String(24), nullable=False)

    from_holder_type: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    from_holder_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True, index=True
    )
    to_holder_type: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    to_holder_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), nullable=True, index=True
    )

    reference_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    reference_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    performed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    material: Mapped[PackagingMaterial] = relationship(back_populates="movements")
