"""Role-Based Access Control (RBAC) and object-level access scope models."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import Boolean, DateTime, ForeignKey, String, UniqueConstraint, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ScopeType(StrEnum):
    """Supported object-level access scopes."""

    COMPANY = "company"
    BRANCH = "branch"
    WAREHOUSE = "warehouse"
    REGION = "region"
    CUSTOMER_ORG = "customer_org"
    CUSTOMER_BRANCH = "customer_branch"
    FARMER_PROFILE = "farmer_profile"
    ASSIGNED_DELIVERY = "assigned_delivery"
    ASSIGNED_TASK = "assigned_task"


class Role(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """System-defined and custom staff/external roles."""

    __tablename__ = "roles"

    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="internal_staff")
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)


class Permission(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Granular capability permission registry."""

    __tablename__ = "permissions"

    code: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    group_name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_high_risk: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active_module: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class RolePermission(Base, UUIDPrimaryKeyMixin):
    """Many-to-many mapping between roles and permissions."""

    __tablename__ = "role_permissions"
    __table_args__ = (
        UniqueConstraint("role_id", "permission_id", name="uq_role_permissions_role_perm"),
    )

    role_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("roles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    permission_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("permissions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class UserRoleAssignment(Base, UUIDPrimaryKeyMixin):
    """Many-to-many mapping between users and roles."""

    __tablename__ = "user_roles"
    __table_args__ = (UniqueConstraint("user_id", "role_id", name="uq_user_roles_user_role"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("roles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assigned_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class UserAccessScope(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Object-level data access scope bound to a user."""

    __tablename__ = "user_access_scopes"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "scope_type", "scope_id", name="uq_user_access_scopes_user_type_id"
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    scope_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    scope_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
