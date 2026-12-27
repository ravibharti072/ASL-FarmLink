"""Delivery dispatch routes and stop tracking models."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import MONEY_NUMERIC, Base, TimestampMixin, UUIDPrimaryKeyMixin


class RouteStatus(StrEnum):
    """Lifecycle status for a delivery dispatch route."""

    PLANNED = "planned"
    DISPATCHED = "dispatched"
    IN_TRANSIT = "in_transit"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class StopStatus(StrEnum):
    """Lifecycle status for a delivery stop."""

    PENDING = "pending"
    OUT_FOR_DELIVERY = "out_for_delivery"
    DELIVERED = "delivered"
    FAILED = "failed"


class DeliveryRoute(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Dispatch route assigned to a driver and vehicle."""

    __tablename__ = "delivery_routes"

    route_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    delivery_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    driver_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    driver_name: Mapped[str] = mapped_column(String(120), nullable=False)
    driver_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    vehicle_number: Mapped[str | None] = mapped_column(String(48), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=RouteStatus.PLANNED.value, index=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    dispatched_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    stops: Mapped[list["DeliveryStop"]] = relationship(
        back_populates="route",
        cascade="all, delete-orphan",
        order_by="DeliveryStop.stop_sequence",
    )


class DeliveryStop(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Individual customer stop on a delivery route with POD tracking."""

    __tablename__ = "delivery_stops"
    __table_args__ = (
        CheckConstraint("stop_sequence >= 1", name="sequence_positive"),
        CheckConstraint("crates_dispatched >= 0", name="crates_dispatched_non_negative"),
        CheckConstraint("crates_returned >= 0", name="crates_returned_non_negative"),
        CheckConstraint("cod_expected_amount >= 0", name="cod_expected_non_negative"),
        CheckConstraint("cod_collected_amount >= 0", name="cod_collected_non_negative"),
    )

    route_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("delivery_routes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("customers.id", ondelete="SET NULL"),
        nullable=True,
    )
    stop_sequence: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    contact_name: Mapped[str] = mapped_column(String(120), nullable=False)
    contact_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    address_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=StopStatus.PENDING.value, index=True
    )
    recipient_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    pod_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    crates_dispatched: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    crates_returned: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cod_expected_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    cod_collected_amount: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    route: Mapped[DeliveryRoute] = relationship(back_populates="stops")
