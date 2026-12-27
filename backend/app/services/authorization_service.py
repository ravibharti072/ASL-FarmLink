"""Reusable RBAC and object-level data access authorization policy engine."""

from dataclasses import dataclass
from uuid import UUID

from app.core.exceptions import ForbiddenException
from app.core.security import UserRole
from app.models.identity import AccountCategory, User
from app.models.rbac import ScopeType


@dataclass(frozen=True)
class AuthenticatedActor:
    """Verified actor context attached to every authenticated request."""

    user: User
    session_id: UUID
    mfa_verified: bool
    role_slugs: frozenset[str]
    permissions: frozenset[str]
    scopes: tuple[tuple[str, str], ...]

    @property
    def is_super_admin(self) -> bool:
        return UserRole.SUPER_ADMIN.value in self.role_slugs

    def has_permission(self, permission_code: str) -> bool:
        return self.is_super_admin or permission_code in self.permissions

    def has_scope(self, scope_type: str, scope_id: str) -> bool:
        if self.is_super_admin or (ScopeType.COMPANY.value, "*") in self.scopes:
            return True
        return (scope_type, scope_id) in self.scopes or (scope_type, "*") in self.scopes


class AuthorizationPolicyService:
    """Enforces permission and object-level access-scope rules to prevent IDOR/BOLA."""

    @staticmethod
    def is_internal_actor(actor: AuthenticatedActor) -> bool:
        return actor.is_super_admin or actor.user.account_category in {
            AccountCategory.PLATFORM_ADMIN.value,
            AccountCategory.INTERNAL_STAFF.value,
        }

    @staticmethod
    def has_company_scope(actor: AuthenticatedActor) -> bool:
        return actor.is_super_admin or actor.has_scope(ScopeType.COMPANY.value, "*")

    @staticmethod
    def get_scoped_customer_ids(actor: AuthenticatedActor) -> set[UUID]:
        ids: set[UUID] = set()
        for scope_type, scope_id in actor.scopes:
            if scope_type == ScopeType.CUSTOMER_ORG.value and scope_id != "*":
                try:
                    ids.add(UUID(scope_id))
                except ValueError:
                    continue
        return ids

    @staticmethod
    def get_scoped_farmer_ids(actor: AuthenticatedActor) -> set[UUID]:
        ids: set[UUID] = set()
        for scope_type, scope_id in actor.scopes:
            if scope_type == ScopeType.FARMER_PROFILE.value and scope_id != "*":
                try:
                    ids.add(UUID(scope_id))
                except ValueError:
                    continue
        return ids

    @staticmethod
    def assert_permission(actor: AuthenticatedActor, permission_code: str) -> None:
        if not actor.has_permission(permission_code):
            raise ForbiddenException(message=f"Missing required permission: {permission_code}")

    @staticmethod
    def assert_scope(actor: AuthenticatedActor, scope_type: str, scope_id: str) -> None:
        if not actor.has_scope(scope_type, scope_id):
            raise ForbiddenException(
                message="You do not have access scope for the requested resource."
            )

    @staticmethod
    def assert_can_access_customer(
        actor: AuthenticatedActor,
        customer_org_id: str,
        branch_id: str | None = None,
    ) -> None:
        """Prevent cross-customer or unauthorized internal access to customer records."""
        if actor.is_super_admin:
            return
        if actor.user.account_category == AccountCategory.CUSTOMER.value:
            if branch_id and actor.has_scope(ScopeType.CUSTOMER_BRANCH.value, branch_id):
                return
            if actor.has_scope(ScopeType.CUSTOMER_ORG.value, customer_org_id):
                return
            raise ForbiddenException(message="Access denied to another customer organization.")

        if actor.user.account_category in {
            AccountCategory.INTERNAL_STAFF.value,
            AccountCategory.PLATFORM_ADMIN.value,
        }:
            AuthorizationPolicyService.assert_permission(actor, "customers.read")
            if actor.has_scope(ScopeType.COMPANY.value, "*") or actor.has_scope(
                ScopeType.CUSTOMER_ORG.value, customer_org_id
            ):
                return
            raise ForbiddenException(message="Customer account is outside your assigned scope.")

        raise ForbiddenException(message="Access denied to customer resources.")

    @staticmethod
    def assert_can_access_farmer(actor: AuthenticatedActor, farmer_id: str) -> None:
        """Prevent cross-farmer or unauthorized access to farmer records/payouts."""
        if actor.is_super_admin:
            return
        if actor.user.account_category == AccountCategory.FARMER.value:
            AuthorizationPolicyService.assert_scope(
                actor, ScopeType.FARMER_PROFILE.value, farmer_id
            )
            return
        if actor.user.account_category in {
            AccountCategory.INTERNAL_STAFF.value,
            AccountCategory.PLATFORM_ADMIN.value,
        }:
            AuthorizationPolicyService.assert_permission(actor, "farmers.read")
            if actor.has_scope(ScopeType.COMPANY.value, "*") or actor.has_scope(
                ScopeType.FARMER_PROFILE.value, farmer_id
            ):
                return
            raise ForbiddenException(message="Farmer profile is outside your assigned scope.")
        raise ForbiddenException(message="Access denied to farmer resources.")

    @staticmethod
    def assert_can_access_delivery(actor: AuthenticatedActor, delivery_id: str) -> None:
        """Prevent drivers from accessing another driver's assigned deliveries."""
        if actor.is_super_admin:
            return
        if actor.user.account_category == AccountCategory.DRIVER.value:
            AuthorizationPolicyService.assert_scope(
                actor, ScopeType.ASSIGNED_DELIVERY.value, delivery_id
            )
            return
        if actor.user.account_category in {
            AccountCategory.INTERNAL_STAFF.value,
            AccountCategory.PLATFORM_ADMIN.value,
        }:
            AuthorizationPolicyService.assert_permission(actor, "logistics.manage")
            return
        raise ForbiddenException(message="Access denied to delivery resources.")

    @staticmethod
    def assert_can_access_warehouse(actor: AuthenticatedActor, warehouse_id: str) -> None:
        """Prevent warehouse staff from accessing unauthorized warehouses."""
        if actor.is_super_admin:
            return
        if actor.user.account_category in {
            AccountCategory.INTERNAL_STAFF.value,
            AccountCategory.PLATFORM_ADMIN.value,
        }:
            AuthorizationPolicyService.assert_permission(actor, "inventory.read")
            if actor.has_scope(ScopeType.COMPANY.value, "*") or actor.has_scope(
                ScopeType.WAREHOUSE.value, warehouse_id
            ):
                return
            raise ForbiddenException(message="Warehouse is outside your assigned scope.")
        raise ForbiddenException(message="Access denied to warehouse resources.")
