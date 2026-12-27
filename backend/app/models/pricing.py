"""Market Price Management and Pricing Engine (MVP) SQLAlchemy models."""

import uuid
from datetime import date
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import Date, ForeignKey, Numeric, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    MONEY_NUMERIC,
    Base,
    ImmutableAuditMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)
from app.models.product import Product


class PriceApprovalStatus(StrEnum):
    """Approval lifecycle for product pricing proposals."""

    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    REJECTED = "rejected"


class DailyMarketPrice(Base, UUIDPrimaryKeyMixin, ImmutableAuditMixin):
    """Daily market reference rates per product and date."""

    __tablename__ = "daily_market_prices"
    __table_args__ = (
        UniqueConstraint("product_id", "price_date", name="uq_daily_market_price_product_date"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    price_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    farmer_existing_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    mandi_wholesale_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    customer_existing_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    market_name: Mapped[str] = mapped_column(String(150), nullable=False)
    source_type: Mapped[str] = mapped_column(String(40), nullable=False, default="manual")
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)

    product: Mapped[Product] = relationship()


class ProductPricingRule(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Configurable per-product pricing engine rules and cost assumptions."""

    __tablename__ = "product_pricing_rules"

    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    target_farmer_benefit_rs: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    target_customer_discount_rs: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    estimated_operating_cost_per_unit: Mapped[Decimal] = mapped_column(
        MONEY_NUMERIC, nullable=False, default=Decimal("0.00")
    )
    estimated_wastage_percent: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), nullable=False, default=Decimal("0.00")
    )
    min_margin_percent: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), nullable=False, default=Decimal("10.00")
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    product: Mapped[Product] = relationship()
