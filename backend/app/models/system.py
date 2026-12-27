"""Internal notifications and company settings SQLAlchemy models."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import MONEY_NUMERIC, Base, TimestampMixin, UUIDPrimaryKeyMixin


class Notification(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Reusable internal notification for order, procurement, delivery, and system events."""

    __tablename__ = "notifications"

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    message: Mapped[str] = mapped_column(String(500), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="system", index=True)
    link_href: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CompanySettings(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Singleton platform company settings (INR, Asia/Kolkata defaults)."""

    __tablename__ = "company_settings"
    __table_args__ = (
        CheckConstraint("is_singleton = true", name="is_singleton_true"),
    )

    is_singleton: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, unique=True
    )

    company_name: Mapped[str] = mapped_column(
        String(150), nullable=False, default="Aerostate Lab — ASL FarmLink"
    )
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    contact_number: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    business_address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="Asia/Kolkata")
    order_cutoff_time: Mapped[str] = mapped_column(String(5), nullable=False, default="20:00")
    minimum_order_value: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    default_packing_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, default="farm"
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
