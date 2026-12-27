"""Product Catalogue (MVP) SQLAlchemy models: categories, products, and price history."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Numeric, String, Uuid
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


class ProductBaseUnit(StrEnum):
    """Supported base units for the product catalogue."""

    KG = "kg"
    GRAM = "gram"
    QUINTAL = "quintal"
    PIECE = "piece"
    BUNCH = "bunch"
    CRATE = "crate"


class ProductStatus(StrEnum):
    """Operational status for products."""

    ACTIVE = "active"
    INACTIVE = "inactive"


class ProductCategory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Product category (e.g., Vegetables, Fruits, Leafy Vegetables)."""

    __tablename__ = "product_categories"

    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(String(300), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)


class Product(Base, UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin):
    """Centralized product catalogue item."""

    __tablename__ = "products"

    product_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False, index=True)
    hindi_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    category_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("product_categories.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    base_unit: Mapped[str] = mapped_column(
        String(24), nullable=False, default=ProductBaseUnit.KG.value
    )
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=ProductStatus.ACTIVE.value, index=True
    )
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    alternative_names: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    description: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    crate_to_base_factor: Mapped[Decimal | None] = mapped_column(QUANTITY_NUMERIC, nullable=True)
    bunch_to_base_factor: Mapped[Decimal | None] = mapped_column(QUANTITY_NUMERIC, nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    category: Mapped[ProductCategory] = relationship()
    prices: Mapped[list["ProductPrice"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )


class ProductPrice(Base, UUIDPrimaryKeyMixin, ImmutableAuditMixin):
    """Append-only price history for products (farmer purchase, customer selling, mandi)."""

    __tablename__ = "product_prices"

    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    farmer_purchase_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    customer_selling_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    reference_mandi_price: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    effective_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    is_current: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)

    # Phase 07 & 08: Pricing Engine & Approval Metadata
    approval_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="approved", index=True
    )
    approved_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    farmer_existing_price: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    customer_existing_price: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    operating_cost_per_unit: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    wastage_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)
    min_margin_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)
    estimated_cost_per_unit: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    contribution_per_unit: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    contribution_margin_percent: Mapped[Decimal | None] = mapped_column(
        Numeric(10, 2), nullable=True
    )
    is_override: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    override_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)

    product: Mapped[Product] = relationship(back_populates="prices")
