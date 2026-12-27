"""Core identity, profile, and invitation SQLAlchemy models."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class AccountCategory(StrEnum):
    """Top-level user identity category."""

    PLATFORM_ADMIN = "platform_admin"
    INTERNAL_STAFF = "internal_staff"
    CUSTOMER = "customer"
    FARMER = "farmer"
    DRIVER = "driver"


class AccountStatus(StrEnum):
    """Consistent account lifecycle status."""

    INVITED = "invited"
    PENDING_VERIFICATION = "pending_verification"
    PENDING_APPROVAL = "pending_approval"
    ACTIVE = "active"
    SUSPENDED = "suspended"
    DEACTIVATED = "deactivated"


class PreferredLanguage(StrEnum):
    """Supported interface languages."""

    EN = "en"
    HI = "hi"


class InvitationStatus(StrEnum):
    """Staff/external invitation lifecycle states."""

    PENDING = "pending"
    ACCEPTED = "accepted"
    EXPIRED = "expired"
    REVOKED = "revoked"


class User(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Authenticated user identity (separate from farmer/customer/staff business profiles)."""

    __tablename__ = "users"

    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True, index=True)
    mobile_number: Mapped[str | None] = mapped_column(
        String(20), unique=True, nullable=True, index=True
    )
    account_category: Mapped[str] = mapped_column(
        String(32), nullable=False, default=AccountCategory.INTERNAL_STAFF.value, index=True
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default=AccountStatus.PENDING_VERIFICATION.value, index=True
    )
    preferred_language: Mapped[str] = mapped_column(
        String(8), nullable=False, default=PreferredLanguage.EN.value
    )
    password_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    mobile_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_mfa_enforced: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    # Temporary security lockout (separate from permanent status)
    failed_login_count: Mapped[int] = mapped_column(nullable=False, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_password_change_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deactivation_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)

    # Relationships
    identities: Mapped[list["UserIdentity"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    profile: Mapped["UserProfile | None"] = relationship(
        back_populates="user", cascade="all, delete-orphan", uselist=False
    )


class UserIdentity(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Authentication provider identities linked to a User."""

    __tablename__ = "user_identities"
    __table_args__ = (
        UniqueConstraint("provider", "identifier", name="uq_user_identities_provider_identifier"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    identifier: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    user: Mapped[User] = relationship(back_populates="identities")


class UserProfile(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Lightweight identity metadata; full business profiles live in Phase 03+ modules."""

    __tablename__ = "user_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    organization_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    branch_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    department: Mapped[str | None] = mapped_column(String(100), nullable=True)
    designation: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)

    user: Mapped[User] = relationship(back_populates="profile")


class UserInvitation(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Cryptographically signed invitation for internal staff or controlled onboarding."""

    __tablename__ = "user_invitations"

    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    mobile_number: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    account_category: Mapped[str] = mapped_column(String(32), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default=InvitationStatus.PENDING.value, index=True
    )
    role_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    scopes: Mapped[list[dict[str, str]]] = mapped_column(JSON, nullable=False, default=list)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accepted_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    invited_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    revoked_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
