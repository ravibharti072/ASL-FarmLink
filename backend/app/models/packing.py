"""Unified packing task models supporting both farm-side and central-store packing."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    QUANTITY_NUMERIC,
    Base,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)
from app.models.farmer import Farmer
from app.models.packaging import PackagingMaterial
from app.models.product import Product


class PackingTaskStatus(StrEnum):
    """Lifecycle status for a unified packing task (farm or central store)."""

    PENDING = "pending"
    MATERIALS_ISSUED = "materials_issued"
    PACKING = "packing"
    PACKED = "packed"
    DISPATCHED = "dispatched"
    CANCELLED = "cancelled"


class PackingTask(Base, UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin):
    """Packing job executed either at a farm or at the central store/warehouse."""

    __tablename__ = "packing_tasks"
    __table_args__ = (
        CheckConstraint(
            "packing_location_type IN ('farm', 'central_store')",
            name="location_type_valid",
        ),
    )

    task_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    packing_location_type: Mapped[str] = mapped_column(
        String(24), nullable=False, default="farm", index=True
    )
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("farmers.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    purchase_order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("purchase_orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    assigned_to_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    scheduled_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=PackingTaskStatus.PENDING.value, index=True
    )
    packing_notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    materials_issued_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    packed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dispatched_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)

    farmer: Mapped[Farmer | None] = relationship()
    items: Mapped[list["PackingTaskItem"]] = relationship(
        back_populates="task", cascade="all, delete-orphan"
    )


class PackingTaskItem(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Line item detailing what to pack, in what packaging material, and with what label."""

    __tablename__ = "packing_task_items"
    __table_args__ = (
        CheckConstraint("target_quantity > 0", name="target_qty_positive"),
        CheckConstraint("pack_count >= 1", name="pack_count_positive"),
        CheckConstraint("expected_material_qty >= 0", name="expected_mat_non_negative"),
    )

    task_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("packing_tasks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("products.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    order_item_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("order_items.id", ondelete="SET NULL"),
        nullable=True,
    )
    packaging_material_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("packaging_materials.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    product_name_snapshot: Mapped[str] = mapped_column(String(150), nullable=False)
    hindi_name_snapshot: Mapped[str] = mapped_column(String(150), nullable=False)
    unit: Mapped[str] = mapped_column(String(24), nullable=False)
    target_quantity: Mapped[Decimal] = mapped_column(QUANTITY_NUMERIC, nullable=False)
    pack_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    weight_per_pack: Mapped[Decimal | None] = mapped_column(QUANTITY_NUMERIC, nullable=True)
    pack_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    expected_material_qty: Mapped[Decimal] = mapped_column(
        QUANTITY_NUMERIC, nullable=False, default=Decimal("0.000")
    )
    material_used_qty: Mapped[Decimal | None] = mapped_column(QUANTITY_NUMERIC, nullable=True)
    packed_qty_confirmed: Mapped[Decimal | None] = mapped_column(QUANTITY_NUMERIC, nullable=True)
    instructions: Mapped[str | None] = mapped_column(String(300), nullable=True)

    task: Mapped[PackingTask] = relationship(back_populates="items")
    product: Mapped[Product] = relationship()
    packaging_material: Mapped[PackagingMaterial | None] = relationship()
