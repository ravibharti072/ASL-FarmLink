"""User, identity, profile, and invitation repositories."""

from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.identity import (
    AccountStatus,
    User,
    UserIdentity,
    UserInvitation,
    UserProfile,
)
from app.models.rbac import UserRoleAssignment


class UserRepository:
    """Data access for User, UserIdentity, and UserProfile."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: UUID) -> User | None:
        return self.db.scalar(select(User).where(User.id == user_id))

    def get_by_email(self, email: str) -> User | None:
        return self.db.scalar(select(User).where(User.email == email.strip().lower()))

    def get_by_mobile(self, mobile: str) -> User | None:
        return self.db.scalar(select(User).where(User.mobile_number == mobile.strip()))

    def get_by_identifier(self, identifier: str) -> User | None:
        cleaned = identifier.strip()
        if "@" in cleaned:
            return self.get_by_email(cleaned)
        return self.db.scalar(
            select(User).where(or_(User.mobile_number == cleaned, User.email == cleaned.lower()))
        )

    def create(self, user: User, profile: UserProfile | None = None) -> User:
        self.db.add(user)
        self.db.flush()
        if profile is not None:
            profile.user_id = user.id
            self.db.add(profile)
            self.db.flush()
        return user

    def get_profile(self, user_id: UUID) -> UserProfile | None:
        return self.db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))

    def upsert_identity(
        self, user_id: UUID, provider: str, identifier: str, is_verified: bool
    ) -> UserIdentity:
        existing = self.db.scalar(
            select(UserIdentity).where(
                UserIdentity.provider == provider, UserIdentity.identifier == identifier
            )
        )
        if existing:
            existing.is_verified = is_verified
            self.db.flush()
            return existing
        identity = UserIdentity(
            user_id=user_id,
            provider=provider,
            identifier=identifier,
            is_verified=is_verified,
        )
        self.db.add(identity)
        self.db.flush()
        return identity

    def count_active_super_admins(self) -> int:
        from app.core.security import UserRole
        from app.models.rbac import Role

        stmt = (
            select(func.count(func.distinct(User.id)))
            .join(UserRoleAssignment, UserRoleAssignment.user_id == User.id)
            .join(Role, Role.id == UserRoleAssignment.role_id)
            .where(
                Role.slug == UserRole.SUPER_ADMIN.value,
                Role.is_active.is_(True),
                User.status == AccountStatus.ACTIVE.value,
            )
        )
        return int(self.db.scalar(stmt) or 0)

    def count_super_admins(self, *, exclude_user_id: UUID | None = None) -> int:
        """Count non-deactivated Super Admin accounts (used to enforce the max-3 cap)."""
        from app.core.security import UserRole
        from app.models.rbac import Role

        stmt = (
            select(func.count(func.distinct(User.id)))
            .join(UserRoleAssignment, UserRoleAssignment.user_id == User.id)
            .join(Role, Role.id == UserRoleAssignment.role_id)
            .where(
                Role.slug == UserRole.SUPER_ADMIN.value,
                Role.is_active.is_(True),
                User.status != AccountStatus.DEACTIVATED.value,
            )
        )
        if exclude_user_id is not None:
            stmt = stmt.where(User.id != exclude_user_id)
        return int(self.db.scalar(stmt) or 0)

    def list_users(
        self,
        *,
        search: str | None = None,
        category: str | None = None,
        status: str | None = None,
        role_id: UUID | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[User], int]:
        stmt = select(User)
        count_stmt = select(func.count(func.distinct(User.id)))

        if role_id is not None:
            stmt = stmt.join(UserRoleAssignment, UserRoleAssignment.user_id == User.id).where(
                UserRoleAssignment.role_id == role_id
            )
            count_stmt = count_stmt.join(
                UserRoleAssignment, UserRoleAssignment.user_id == User.id
            ).where(UserRoleAssignment.role_id == role_id)

        if search:
            from app.core.security import escape_like

            like_pattern = f"%{escape_like(search.strip())}%"
            cond = or_(
                User.full_name.ilike(like_pattern, escape="\\"),
                User.email.ilike(like_pattern, escape="\\"),
                User.mobile_number.ilike(like_pattern, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if category:
            stmt = stmt.where(User.account_category == category)
            count_stmt = count_stmt.where(User.account_category == category)

        if status:
            stmt = stmt.where(User.status == status)
            count_stmt = count_stmt.where(User.status == status)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(stmt.order_by(User.created_at.desc()).offset(offset).limit(limit)).all()
        )
        return items, total

    def has_any_super_admin(self) -> bool:
        from app.core.security import UserRole
        from app.models.rbac import Role

        stmt = (
            select(func.count(func.distinct(User.id)))
            .join(UserRoleAssignment, UserRoleAssignment.user_id == User.id)
            .join(Role, Role.id == UserRoleAssignment.role_id)
            .where(Role.slug == UserRole.SUPER_ADMIN.value)
        )
        return int(self.db.scalar(stmt) or 0) > 0


class InvitationRepository:
    """Data access for UserInvitation."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, invitation: UserInvitation) -> UserInvitation:
        self.db.add(invitation)
        self.db.flush()
        return invitation

    def get_by_id(self, invitation_id: UUID) -> UserInvitation | None:
        return self.db.scalar(select(UserInvitation).where(UserInvitation.id == invitation_id))

    def get_by_token_hash(self, token_hash: str) -> UserInvitation | None:
        return self.db.scalar(select(UserInvitation).where(UserInvitation.token_hash == token_hash))

    def list_invitations(
        self, *, status: str | None = None, offset: int = 0, limit: int = 20
    ) -> tuple[list[UserInvitation], int]:
        stmt = select(UserInvitation)
        count_stmt = select(func.count(UserInvitation.id))
        if status:
            stmt = stmt.where(UserInvitation.status == status)
            count_stmt = count_stmt.where(UserInvitation.status == status)
        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(UserInvitation.created_at.desc()).offset(offset).limit(limit)
            ).all()
        )
        return items, total
