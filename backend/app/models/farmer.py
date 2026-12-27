"""Farmer management (MVP) SQLAlchemy models: profile, payment details, produce availability."""

import uuid
from datetime import date
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import Boolean, Date, ForeignKey, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import (
    MONEY_NUMERIC,
    QUANTITY_NUMERIC,
    Base,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class FarmerStatus(StrEnum):
    """Operational status for farmer records."""

    ACTIVE = "active"
    INACTIVE = "inactive"


class CommunicationMethod(StrEnum):
    """Preferred farmer communication channel."""

    WHATSAPP = "whatsapp"
    PHONE_CALL = "phone_call"


class PaymentMethod(StrEnum):
    """Preferred farmer payout method."""

    CASH = "cash"
    UPI = "upi"
    BANK_TRANSFER = "bank_transfer"


class Farmer(Base, UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin):
    """Managed farmer supplier entity (independent of portal login account)."""

    __tablename__ = "farmers"

    farmer_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    mobile_number: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    alternate_mobile_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    village: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    district: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    pickup_address: Mapped[str] = mapped_column(String(500), nullable=False)
    preferred_communication: Mapped[str] = mapped_column(
        String(24), nullable=False, default=CommunicationMethod.WHATSAPP.value
    )
    preferred_language: Mapped[str] = mapped_column(String(8), nullable=False, default="hi")
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=FarmerStatus.ACTIVE.value, index=True
    )
    notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    linked_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        unique=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    payment_detail: Mapped["FarmerPaymentDetail | None"] = relationship(
        back_populates="farmer", cascade="all, delete-orphan", uselist=False
    )
    produce_availabilities: Mapped[list["FarmerProduceAvailability"]] = relationship(
        back_populates="farmer", cascade="all, delete-orphan"
    )
    supplied_products: Mapped[list["FarmerProduct"]] = relationship(
        back_populates="farmer", cascade="all, delete-orphan"
    )


class FarmerProduct(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Standing mapping between a farmer and the catalog products they supply."""

    __tablename__ = "farmer_products"
    __table_args__ = (
        UniqueConstraint("farmer_id", "product_id", name="uq_farmer_product"),
    )

    farmer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("farmers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    farmer: Mapped[Farmer] = relationship(back_populates="supplied_products")


class FarmerPaymentDetail(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Optional sensitive banking/UPI details for a farmer."""

    __tablename__ = "farmer_payment_details"

    farmer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("farmers.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    account_holder_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    bank_account_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    ifsc_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    upi_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    preferred_payment_method: Mapped[str | None] = mapped_column(String(24), nullable=True)

    farmer: Mapped[Farmer] = relationship(back_populates="payment_detail")


class FarmerProduceAvailability(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Produce availability declared for a farmer (compatible with future Product catalog)."""

    __tablename__ = "farmer_produce_availabilities"

    farmer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("farmers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), nullable=True, index=True
    )
    product_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    available_quantity: Mapped[Decimal] = mapped_column(QUANTITY_NUMERIC, nullable=False)
    unit: Mapped[str] = mapped_column(String(24), nullable=False)
    expected_purchase_price: Mapped[Decimal] = mapped_column(MONEY_NUMERIC, nullable=False)
    availability_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    farmer: Mapped[Farmer] = relationship(back_populates="produce_availabilities")
