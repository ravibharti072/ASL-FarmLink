"""Repositories for roles, permissions, role assignments, and access scopes."""

from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.rbac import (
    Permission,
    Role,
    RolePermission,
    UserAccessScope,
    UserRoleAssignment,
)


class RoleRepository:
    """Data access for Role, RolePermission, and UserRoleAssignment."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_roles(self, *, include_inactive: bool = True) -> list[Role]:
        stmt = select(Role)
        if not include_inactive:
            stmt = stmt.where(Role.is_active.is_(True))
        return list(self.db.scalars(stmt.order_by(Role.is_system.desc(), Role.name.asc())).all())

    def get_by_id(self, role_id: UUID) -> Role | None:
        return self.db.scalar(select(Role).where(Role.id == role_id))

    def get_by_slug(self, slug: str) -> Role | None:
        return self.db.scalar(select(Role).where(Role.slug == slug))

    def get_by_ids(self, role_ids: list[UUID]) -> list[Role]:
        if not role_ids:
            return []
        return list(self.db.scalars(select(Role).where(Role.id.in_(role_ids))).all())

    def create(self, role: Role) -> Role:
        self.db.add(role)
        self.db.flush()
        return role

    def count_assigned_users(self, role_id: UUID) -> int:
        return int(
            self.db.scalar(
                select(func.count(UserRoleAssignment.id)).where(
                    UserRoleAssignment.role_id == role_id
                )
            )
            or 0
        )

    def get_role_permissions(self, role_id: UUID) -> list[Permission]:
        stmt = (
            select(Permission)
            .join(RolePermission, RolePermission.permission_id == Permission.id)
            .where(RolePermission.role_id == role_id)
            .order_by(Permission.group_name.asc(), Permission.code.asc())
        )
        return list(self.db.scalars(stmt).all())

    def replace_role_permissions(self, role_id: UUID, permission_ids: list[UUID]) -> None:
        self.db.execute(delete(RolePermission).where(RolePermission.role_id == role_id))
        for perm_id in set(permission_ids):
            self.db.add(RolePermission(role_id=role_id, permission_id=perm_id))
        self.db.flush()

    def get_user_roles(self, user_id: UUID) -> list[Role]:
        stmt = (
            select(Role)
            .join(UserRoleAssignment, UserRoleAssignment.role_id == Role.id)
            .where(UserRoleAssignment.user_id == user_id)
            .order_by(Role.name.asc())
        )
        return list(self.db.scalars(stmt).all())

    def get_user_effective_permissions(self, user_id: UUID) -> list[str]:
        stmt = (
            select(func.distinct(Permission.code))
            .join(RolePermission, RolePermission.permission_id == Permission.id)
            .join(Role, Role.id == RolePermission.role_id)
            .join(UserRoleAssignment, UserRoleAssignment.role_id == Role.id)
            .where(UserRoleAssignment.user_id == user_id, Role.is_active.is_(True))
        )
        return sorted(self.db.scalars(stmt).all())

    def replace_user_roles(
        self, user_id: UUID, role_ids: list[UUID], assigned_by: UUID | None
    ) -> None:
        self.db.execute(delete(UserRoleAssignment).where(UserRoleAssignment.user_id == user_id))
        for r_id in set(role_ids):
            self.db.add(UserRoleAssignment(user_id=user_id, role_id=r_id, assigned_by=assigned_by))
        self.db.flush()


class PermissionRepository:
    """Data access for Permission registry."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_all(self) -> list[Permission]:
        return list(
            self.db.scalars(
                select(Permission).order_by(Permission.group_name.asc(), Permission.code.asc())
            ).all()
        )

    def get_by_codes(self, codes: list[str]) -> list[Permission]:
        if not codes:
            return []
        return list(self.db.scalars(select(Permission).where(Permission.code.in_(codes))).all())


class ScopeRepository:
    """Data access for object-level UserAccessScope."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_user_scopes(self, user_id: UUID) -> list[UserAccessScope]:
        return list(
            self.db.scalars(
                select(UserAccessScope)
                .where(UserAccessScope.user_id == user_id)
                .order_by(UserAccessScope.scope_type.asc(), UserAccessScope.scope_id.asc())
            ).all()
        )

    def replace_user_scopes(
        self, user_id: UUID, scopes: list[tuple[str, str]], created_by: UUID | None
    ) -> list[UserAccessScope]:
        self.db.execute(delete(UserAccessScope).where(UserAccessScope.user_id == user_id))
        created: list[UserAccessScope] = []
        for scope_type, scope_id in set(scopes):
            obj = UserAccessScope(
                user_id=user_id,
                scope_type=scope_type,
                scope_id=scope_id,
                created_by=created_by,
            )
            self.db.add(obj)
            created.append(obj)
        self.db.flush()
        return created
