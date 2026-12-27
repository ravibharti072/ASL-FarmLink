"""Role and permission administration service with privilege-escalation guards."""

from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import (
    AppException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from app.core.security import UserRole
from app.models.rbac import Role
from app.repositories.rbac_repo import PermissionRepository, RoleRepository
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor

VALID_ROLE_CATEGORIES = frozenset({"platform_admin", "internal_staff", "external"})
EXTERNAL_ALLOWED_PERMISSIONS = frozenset(
    {
        "products.read",
        "orders.read",
        "orders.create",
        "procurement.read",
        "finance.read",
        "deliveries.update",
    }
)


class RoleService:
    """Manages roles, permission matrices, and delegation safety."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.role_repo = RoleRepository(db)
        self.perm_repo = PermissionRepository(db)
        self.audit = AuditService(db)

    def list_roles_with_counts(self) -> list[dict[str, object]]:
        roles = self.role_repo.list_roles(include_inactive=True)
        return [
            {
                "role": r,
                "user_count": self.role_repo.count_assigned_users(r.id),
                "permissions": self.role_repo.get_role_permissions(r.id),
            }
            for r in roles
        ]

    def get_role_detail(self, role_id: UUID) -> dict[str, object]:
        role = self.role_repo.get_by_id(role_id)
        if role is None:
            raise NotFoundException(message="Role not found.")
        return {
            "role": role,
            "user_count": self.role_repo.count_assigned_users(role.id),
            "permissions": self.role_repo.get_role_permissions(role.id),
        }

    def create_role(
        self,
        *,
        name: str,
        slug: str,
        description: str | None,
        category: str,
        permission_codes: list[str],
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> dict[str, object]:
        clean_slug = slug.strip().lower().replace(" ", "_")
        if category not in VALID_ROLE_CATEGORIES:
            raise AppException(
                message="Invalid role category.",
                code="INVALID_CATEGORY",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if category == "platform_admin" and not actor.is_super_admin:
            raise ForbiddenException(message="Only a Super Admin can create platform admin roles.")
        if self.role_repo.get_by_slug(clean_slug):
            raise ConflictException(message=f"Role slug '{clean_slug}' already exists.")

        perms = self.perm_repo.get_by_codes(permission_codes)
        if len(perms) != len(set(permission_codes)):
            raise AppException(
                message="One or more permission codes are invalid.",
                code="INVALID_PERMISSIONS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if not actor.is_super_admin:
            missing = set(permission_codes) - actor.permissions
            if missing:
                raise ForbiddenException(message="Cannot grant permissions you do not hold.")
        if category == "external":
            disallowed = set(permission_codes) - EXTERNAL_ALLOWED_PERMISSIONS
            if disallowed:
                raise ForbiddenException(
                    message=(
                        "External roles may only contain portal-safe permissions; "
                        f"disallowed: {', '.join(sorted(disallowed))}."
                    )
                )

        role = Role(
            name=name.strip(),
            slug=clean_slug,
            description=description,
            category=category,
            is_system=False,
            is_active=True,
        )
        self.role_repo.create(role)
        self.role_repo.replace_role_permissions(role.id, [p.id for p in perms])
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="role",
            target_entity_id=role.id,
            action="role.created",
            ip_address=ip_address,
            details={"slug": role.slug, "permissions": permission_codes},
        )
        return {"role": role, "user_count": 0, "permissions": perms}

    def update_role(
        self,
        *,
        role_id: UUID,
        name: str | None,
        description: str | None,
        is_active: bool | None,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Role:
        role = self.role_repo.get_by_id(role_id)
        if role is None:
            raise NotFoundException(message="Role not found.")
        if role.slug == UserRole.SUPER_ADMIN.value and is_active is False:
            raise ForbiddenException(message="Super Admin role cannot be deactivated.")
        if role.is_system and is_active is False:
            raise ForbiddenException(message="Core system roles cannot be deactivated.")
        if (role.is_system or role.category == "platform_admin") and not actor.is_super_admin:
            raise ForbiddenException(
                message="Only a Super Admin can modify system or platform admin roles."
            )
        if not actor.is_super_admin:
            current_codes = {p.code for p in self.role_repo.get_role_permissions(role.id)}
            if not current_codes.issubset(actor.permissions):
                raise ForbiddenException(
                    message="Cannot modify a role holding permissions you do not possess."
                )

        if name is not None:
            role.name = name.strip()
        if description is not None:
            role.description = description
        if is_active is not None:
            role.is_active = is_active
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="role",
            target_entity_id=role.id,
            action="role.updated",
            ip_address=ip_address,
        )
        return role

    def update_role_permissions(
        self,
        *,
        role_id: UUID,
        permission_codes: list[str],
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> list:
        role = self.role_repo.get_by_id(role_id)
        if role is None:
            raise NotFoundException(message="Role not found.")
        if role.slug == UserRole.SUPER_ADMIN.value:
            raise ForbiddenException(
                message="Super Admin system role permissions cannot be restricted."
            )
        if (role.is_system or role.category == "platform_admin") and not actor.is_super_admin:
            raise ForbiddenException(
                message="Only a Super Admin can modify system or platform admin role permissions."
            )
        if role.category == "external":
            disallowed = set(permission_codes) - EXTERNAL_ALLOWED_PERMISSIONS
            if disallowed:
                raise ForbiddenException(
                    message=(
                        "External roles may only contain portal-safe permissions; "
                        f"disallowed: {', '.join(sorted(disallowed))}."
                    )
                )

        perms = self.perm_repo.get_by_codes(permission_codes)
        if len(perms) != len(set(permission_codes)):
            raise AppException(
                message="One or more permission codes are invalid.",
                code="INVALID_PERMISSIONS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if not actor.is_super_admin:
            current_codes = {p.code for p in self.role_repo.get_role_permissions(role.id)}
            if not current_codes.issubset(actor.permissions):
                raise ForbiddenException(
                    message="Cannot modify a role holding permissions you do not possess."
                )
            missing = set(permission_codes) - actor.permissions
            if missing:
                raise ForbiddenException(message="Cannot delegate permissions you do not hold.")

        self.role_repo.replace_role_permissions(role.id, [p.id for p in perms])
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="role",
            target_entity_id=role.id,
            action="role.permissions_updated",
            ip_address=ip_address,
            details={"slug": role.slug, "permissions": sorted(set(permission_codes))},
        )
        return perms
