"""Customer Management (MVP) SQLAlchemy model."""

import uuid
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    MONEY_NUMERIC,
    Base,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class CustomerType(StrEnum):
    """Commercial customer business categories."""

    RESTAURANT = "restaurant"
    HOTEL = "hotel"
    CAFE = "cafe"
    CATERER = "caterer"
    STREET_FOOD_VENDOR = "street_food_vendor"
    VEGETABLE_SELLER = "vegetable_seller"
    FRUIT_SELLER = "fruit_seller"
    OTHER = "other"


class OrderingMethod(StrEnum):
    """Preferred customer ordering channel."""

    WHATSAPP = "whatsapp"
    PHONE_CALL = "phone_call"
    WEB_PORTAL = "web_portal"


class CustomerStatus(StrEnum):
    """Operational status for customer records."""

    ACTIVE = "active"
    INACTIVE = "inactive"


class CustomerPaymentMethod(StrEnum):
    """Preferred customer payment method."""

    CASH = "cash"
    UPI = "upi"
    BANK_TRANSFER = "bank_transfer"


class PaymentTerms(StrEnum):
    """Commercial payment terms."""

    IMMEDIATE = "immediate"
    DAILY = "daily"
    WEEKLY = "weekly"
    CREDIT = "credit"


class Customer(Base, UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin):
    """Managed B2B commercial customer entity."""

    __tablename__ = "customers"

    customer_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    business_name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    contact_person_name: Mapped[str] = mapped_column(String(150), nullable=False)
    mobile_number: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    alternate_mobile_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    customer_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    delivery_address: Mapped[str] = mapped_column(String(500), nullable=False)
    gps_location: Mapped[str | None] = mapped_column(String(120), nullable=True)
    gstin: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    preferred_ordering_method: Mapped[str] = mapped_column(
        String(24), nullable=False, default=OrderingMethod.WHATSAPP.value
    )
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=CustomerStatus.ACTIVE.value, index=True
    )
    notes: Mapped[str | None] = mapped_column(String(1000), nullable=True)

    # Delivery & payment preferences
    preferred_delivery_time: Mapped[str | None] = mapped_column(String(64), nullable=True)
    delivery_instructions: Mapped[str | None] = mapped_column(String(500), nullable=True)
    preferred_payment_method: Mapped[str] = mapped_column(
        String(24), nullable=False, default=CustomerPaymentMethod.UPI.value
    )
    payment_terms: Mapped[str] = mapped_column(
        String(24), nullable=False, default=PaymentTerms.IMMEDIATE.value
    )
    credit_limit: Mapped[Decimal | None] = mapped_column(MONEY_NUMERIC, nullable=True)
    payment_due_days: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Optional portal login link
    linked_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        unique=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
