"""Employee master model covering partners (co-founders), staff, and drivers."""

import uuid
from datetime import date
from enum import StrEnum

from sqlalchemy import CheckConstraint, Date, ForeignKey, String
from sqlalchemy import Uuid as UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import (
    Base,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)


class EmployeeType(StrEnum):
    """Employment classification for internal people and partners."""

    PARTNER = "partner"
    STAFF = "staff"
    DRIVER = "driver"


class EmployeeStatus(StrEnum):
    """Lifecycle status of an employee master record."""

    ACTIVE = "active"
    INACTIVE = "inactive"
    EXITED = "exited"


class Employee(Base, UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin):
    """Master record for hired staff, drivers, and founding partners."""

    __tablename__ = "employees"
    __table_args__ = (
        CheckConstraint(
            "employee_type IN ('partner', 'staff', 'driver')",
            name="employee_type_valid",
        ),
        CheckConstraint(
            "status IN ('active', 'inactive', 'exited')",
            name="status_valid",
        ),
    )

    employee_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    mobile_number: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    employee_type: Mapped[str] = mapped_column(
        String(24), nullable=False, default=EmployeeType.STAFF.value, index=True
    )
    designation: Mapped[str | None] = mapped_column(String(120), nullable=True)
    department: Mapped[str | None] = mapped_column(String(120), nullable=True)
    joining_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=EmployeeStatus.ACTIVE.value, index=True
    )
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    linked_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        unique=True,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
