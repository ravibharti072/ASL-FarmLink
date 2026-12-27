"""SQLAlchemy 2.x base model, reusable mixins, and domain column conventions."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, MetaData, Numeric, String, func
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Naming convention for deterministic Alembic migrations
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

# Reusable precision types — NEVER use float for monetary values or produce weights
MONEY_NUMERIC = Numeric(14, 2)  # Up to 999,999,999,999.99 INR
QUANTITY_NUMERIC = Numeric(12, 3)  # Up to 999,999,999.999 kg/units
RATE_NUMERIC = Numeric(10, 4)  # Percentage/margin rates


class UnitOfMeasure(StrEnum):
    """Explicit units of measurement for produce procurement and sales."""

    KG = "kg"
    QUINTAL = "quintal"
    TON = "ton"
    PIECE = "piece"
    DOZEN = "dozen"
    CRATE = "crate"
    BUNCH = "bunch"
    BAG = "bag"
    LITER = "liter"


class Base(DeclarativeBase):
    """Shared declarative base for all SQLAlchemy 2.x models."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class UUIDPrimaryKeyMixin:
    """UUID primary key mixin for business entities."""

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )


class TimestampMixin:
    """UTC created_at and updated_at timestamp mixin."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class SoftDeleteMixin:
    """Soft deletion mixin for appropriate non-ledger entities."""

    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
        index=True,
    )

    @property
    def is_deleted(self) -> bool:
        """Return True if the record has been soft-deleted."""
        return self.deleted_at is not None


class ImmutableAuditMixin:
    """Created-only UTC timestamp mixin for immutable financial/inventory ledgers."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    created_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
