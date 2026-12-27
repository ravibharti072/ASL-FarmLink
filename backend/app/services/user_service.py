"""User administration, lifecycle state transitions, role/scope assignment, and invitations."""

from datetime import timedelta
from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import (
    AppException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from app.core.security import (
    UserRole,
    generate_opaque_token,
    hash_password,
    hash_secret_token,
    normalize_email,
    normalize_mobile,
    validate_password_strength,
)
from app.models.customer import Customer
from app.models.employee import Employee, EmployeeStatus, EmployeeType
from app.models.farmer import Farmer
from app.models.identity import (
    AccountCategory,
    AccountStatus,
    InvitationStatus,
    User,
    UserInvitation,
    UserProfile,
)
from app.models.rbac import ScopeType
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.repositories.session_repo import (
    LoginAttemptRepository,
    MFARepository,
    PasswordResetRepository,
    SessionRepository,
)
from app.repositories.user_repo import InvitationRepository, UserRepository
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.session_service import SessionService
from app.utils.datetime import utc_now

MAX_SUPER_ADMINS = 3

EXTERNAL_CATEGORIES = frozenset(
    {
        AccountCategory.CUSTOMER.value,
        AccountCategory.FARMER.value,
        AccountCategory.DRIVER.value,
    }
)


class UserService:
    """Business logic for user management and invitations."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.user_repo = UserRepository(db)
        self.invitation_repo = InvitationRepository(db)
        self.role_repo = RoleRepository(db)
        self.scope_repo = ScopeRepository(db)
        self.session_repo = SessionRepository(db)
        self.mfa_repo = MFARepository(db)
        self.attempt_repo = LoginAttemptRepository(db)
        self.reset_repo = PasswordResetRepository(db)
        self.session_service = SessionService(db, settings=self.settings)
        self.audit = AuditService(db)

    def _is_target_super_admin(self, target_user: User) -> bool:
        return any(
            r.slug == UserRole.SUPER_ADMIN.value
            for r in self.role_repo.get_user_roles(target_user.id)
        )

    def _assert_can_manage_target_user(
        self, target_user: User, actor: AuthenticatedActor
    ) -> None:
        if not actor.is_super_admin and self._is_target_super_admin(target_user):
            raise ForbiddenException(
                message="Only a Super Admin can modify or revoke a Super Admin account."
            )

    def _validate_role_assignment_rules(
        self,
        *,
        account_category: str,
        roles: list,
        actor: AuthenticatedActor,
    ) -> None:
        valid_categories = {c.value for c in AccountCategory}
        if account_category not in valid_categories:
            raise AppException(
                message="Invalid account category.",
                code="INVALID_CATEGORY",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if (
            account_category == AccountCategory.PLATFORM_ADMIN.value
            and not actor.is_super_admin
        ):
            raise ForbiddenException(
                message="Only a Super Admin can assign or invite platform admin accounts."
            )

        for r in roles:
            if not r.is_active:
                raise AppException(
                    message=f"Role '{r.name}' is inactive and cannot be assigned.",
                    code="INACTIVE_ROLE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if account_category in EXTERNAL_CATEGORIES and r.category != "external":
                raise ForbiddenException(
                    message="External users cannot be assigned internal staff or admin roles."
                )
            if (
                account_category == AccountCategory.INTERNAL_STAFF.value
                and r.category == "platform_admin"
                and not actor.is_super_admin
            ):
                raise ForbiddenException(
                    message="Only a Super Admin can assign platform admin roles."
                )
            if not actor.is_super_admin:
                if r.slug == UserRole.SUPER_ADMIN.value:
                    raise ForbiddenException(
                        message="Only a Super Admin can assign the Super Admin role."
                    )
                role_perms = {p.code for p in self.role_repo.get_role_permissions(r.id)}
                if not role_perms.issubset(actor.permissions):
                    raise ForbiddenException(
                        message=(
                            f"Cannot assign role '{r.name}' containing permissions "
                            "you do not hold."
                        )
                    )

    def _validate_scopes_grant(
        self, scopes: list[tuple[str, str]], actor: AuthenticatedActor
    ) -> None:
        if actor.is_super_admin:
            return
        for scope_type, scope_id in scopes:
            if scope_type == "company" and scope_id == "*" and not actor.has_scope("company", "*"):
                raise ForbiddenException(
                    message="Cannot grant company-wide scope that you do not hold."
                )
            if not actor.has_scope(scope_type, scope_id):
                raise ForbiddenException(
                    message=f"Cannot grant access scope '{scope_type}:{scope_id}' you do not hold."
                )

    def _ensure_not_last_super_admin(self, target_user: User) -> None:
        roles = self.role_repo.get_user_roles(target_user.id)
        is_super = any(r.slug == UserRole.SUPER_ADMIN.value for r in roles)
        if is_super and target_user.status == AccountStatus.ACTIVE.value:
            if self.user_repo.count_active_super_admins() <= 1:
                raise ConflictException(
                    message="Cannot suspend, deactivate, or demote the last active Super Admin."
                )

    def _ensure_super_admin_capacity(self, *, exclude_user_id: UUID | None = None) -> None:
        if self.user_repo.count_super_admins(exclude_user_id=exclude_user_id) >= MAX_SUPER_ADMINS:
            raise ConflictException(
                message=f"Maximum of {MAX_SUPER_ADMINS} Super Admin accounts are allowed."
            )

    def get_limits(self) -> dict[str, int]:
        count = self.user_repo.count_super_admins()
        return {
            "max_super_admins": MAX_SUPER_ADMINS,
            "super_admin_count": count,
            "remaining_super_admin_slots": max(0, MAX_SUPER_ADMINS - count),
        }

    def create_user(
        self,
        *,
        full_name: str,
        email: str | None,
        mobile_number: str | None,
        password: str,
        account_category: str,
        preferred_language: str,
        role_ids: list[UUID],
        department: str | None = None,
        designation: str | None = None,
        linked_customer_id: UUID | None = None,
        linked_farmer_id: UUID | None = None,
        linked_employee_id: UUID | None = None,
        scopes: list[tuple[str, str]] | None = None,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> dict[str, object]:
        norm_email = normalize_email(email)
        norm_mobile = normalize_mobile(mobile_number)
        if not norm_email and not norm_mobile:
            raise AppException(
                message="Either email or mobile number is required to create a user.",
                code="VALIDATION_ERROR",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        pw_errors = validate_password_strength(password, settings=self.settings)
        if pw_errors:
            raise AppException(
                message=" ".join(pw_errors),
                code="WEAK_PASSWORD",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if norm_email and self.user_repo.get_by_email(norm_email) is not None:
            raise ConflictException(message="A user with this email already exists.")
        if norm_mobile and self.user_repo.get_by_mobile(norm_mobile) is not None:
            raise ConflictException(message="A user with this mobile number already exists.")

        roles = self.role_repo.get_by_ids(role_ids)
        if len(roles) != len(set(role_ids)) or not roles:
            raise AppException(
                message="At least one valid role must be assigned.",
                code="INVALID_ROLES",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        self._validate_role_assignment_rules(
            account_category=account_category, roles=roles, actor=actor
        )

        is_super = account_category == AccountCategory.PLATFORM_ADMIN.value or any(
            r.slug == UserRole.SUPER_ADMIN.value for r in roles
        )
        if is_super:
            self._ensure_super_admin_capacity()

        # Enforce mandatory master-list linking for Customer, Farmer, and Employee/Partner accounts
        if account_category == AccountCategory.CUSTOMER.value and linked_customer_id is None:
            raise AppException(
                message=(
                    "Customer login accounts must be linked to an existing customer "
                    "from the Customer master list."
                ),
                code="CUSTOMER_PROFILE_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if account_category == AccountCategory.FARMER.value and linked_farmer_id is None:
            raise AppException(
                message=(
                    "Farmer login accounts must be linked to an existing farmer "
                    "from the Farmer master list."
                ),
                code="FARMER_PROFILE_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        linked_employee: Employee | None = None
        if account_category in {
            AccountCategory.PLATFORM_ADMIN.value,
            AccountCategory.INTERNAL_STAFF.value,
            AccountCategory.DRIVER.value,
        }:
            if linked_employee_id is None:
                raise AppException(
                    message=(
                        "Employee, Driver, and Partner (Super Admin) login accounts must be "
                        "linked to an existing record from the Employees master list."
                    ),
                    code="EMPLOYEE_PROFILE_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            linked_employee = self.db.get(Employee, linked_employee_id)
            if linked_employee is None or linked_employee.deleted_at is not None:
                raise NotFoundException(message="Employee profile not found.")
            if linked_employee.status != EmployeeStatus.ACTIVE.value:
                raise AppException(
                    message="Only active employees can be granted a login account.",
                    code="EMPLOYEE_NOT_ACTIVE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if linked_employee.linked_user_id is not None:
                raise ConflictException(
                    message="This employee already has a linked login account."
                )
            if is_super and linked_employee.employee_type != EmployeeType.PARTNER.value:
                raise AppException(
                    message="Super Admin accounts can only be linked to a 'partner' employee.",
                    code="PARTNER_EMPLOYEE_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

        # Resolve customer/farmer links before inserting the user
        linked_customer: Customer | None = None
        linked_farmer: Farmer | None = None
        if linked_customer_id is not None:
            if account_category != AccountCategory.CUSTOMER.value:
                raise AppException(
                    message="linked_customer_id can only be used for Customer accounts.",
                    code="INVALID_LINK",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            AuthorizationPolicyService.assert_can_access_customer(actor, str(linked_customer_id))
            linked_customer = self.db.get(Customer, linked_customer_id)
            if linked_customer is None or linked_customer.deleted_at is not None:
                raise NotFoundException(message="Customer profile not found.")
            if linked_customer.linked_user_id is not None:
                raise ConflictException(
                    message="This customer profile already has a linked login account."
                )
        if linked_farmer_id is not None:
            if account_category != AccountCategory.FARMER.value:
                raise AppException(
                    message="linked_farmer_id can only be used for Farmer accounts.",
                    code="INVALID_LINK",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            AuthorizationPolicyService.assert_can_access_farmer(actor, str(linked_farmer_id))
            linked_farmer = self.db.get(Farmer, linked_farmer_id)
            if linked_farmer is None or linked_farmer.deleted_at is not None:
                raise NotFoundException(message="Farmer profile not found.")
            if linked_farmer.linked_user_id is not None:
                raise ConflictException(
                    message="This farmer profile already has a linked login account."
                )

        effective_scopes: list[tuple[str, str]] = list(scopes or [])
        if linked_customer is not None:
            pair = (ScopeType.CUSTOMER_ORG.value, str(linked_customer.id))
            if pair not in effective_scopes:
                effective_scopes.append(pair)
        elif linked_farmer is not None:
            pair = (ScopeType.FARMER_PROFILE.value, str(linked_farmer.id))
            if pair not in effective_scopes:
                effective_scopes.append(pair)
        elif (
            account_category
            in {AccountCategory.PLATFORM_ADMIN.value, AccountCategory.INTERNAL_STAFF.value}
            and not effective_scopes
        ):
            effective_scopes.append((ScopeType.COMPANY.value, "*"))

        self._validate_scopes_grant(effective_scopes, actor)

        profile = UserProfile(
            organization_name=(
                linked_customer.business_name if linked_customer is not None else None
            ),
            department=department.strip() if department and department.strip() else None,
            designation=(
                designation.strip()
                if designation and designation.strip()
                else (
                    "Customer"
                    if linked_customer is not None
                    else ("Farmer" if linked_farmer is not None else None)
                )
            ),
        )

        user = User(
            full_name=full_name.strip(),
            email=norm_email,
            mobile_number=norm_mobile,
            account_category=account_category,
            status=AccountStatus.ACTIVE.value,
            preferred_language=preferred_language,
            password_hash=hash_password(password),
            email_verified=bool(norm_email),
            mobile_verified=bool(norm_mobile),
            is_mfa_enforced=is_super,
            created_by=actor.user.id,
        )
        self.user_repo.create(user, profile)

        role_id_list = [r.id for r in roles]
        self.role_repo.replace_user_roles(user.id, role_id_list, assigned_by=actor.user.id)
        if effective_scopes:
            self.scope_repo.replace_user_scopes(
                user.id, effective_scopes, created_by=actor.user.id
            )

        if linked_customer is not None:
            linked_customer.linked_user_id = user.id
        if linked_farmer is not None:
            linked_farmer.linked_user_id = user.id
        if linked_employee is not None:
            linked_employee.linked_user_id = user.id
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="user.created",
            ip_address=ip_address,
            details={
                "account_category": account_category,
                "role_slugs": [r.slug for r in roles],
                "linked_customer_id": str(linked_customer.id) if linked_customer else None,
                "linked_farmer_id": str(linked_farmer.id) if linked_farmer else None,
            },
        )
        return {"user": user, "roles": roles, "mfa_enabled": False}

    def list_users(
        self,
        *,
        search: str | None = None,
        category: str | None = None,
        status_filter: str | None = None,
        role_id: UUID | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[dict[str, object]], int]:
        users, total = self.user_repo.list_users(
            search=search,
            category=category,
            status=status_filter,
            role_id=role_id,
            offset=offset,
            limit=limit,
        )
        enriched = []
        for u in users:
            roles = self.role_repo.get_user_roles(u.id)
            mfa_cred = self.mfa_repo.get_credential(u.id)
            enriched.append(
                {
                    "user": u,
                    "roles": roles,
                    "mfa_enabled": bool(mfa_cred and mfa_cred.is_enabled),
                }
            )
        return enriched, total

    def get_user_detail(self, user_id: UUID) -> dict[str, object]:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise NotFoundException(message="User not found.")
        profile = self.user_repo.get_profile(user_id)
        roles = self.role_repo.get_user_roles(user_id)
        permissions = self.role_repo.get_user_effective_permissions(user_id)
        scopes = self.scope_repo.list_user_scopes(user_id)
        sessions = self.session_repo.list_active_for_user(user_id)
        attempts = self.attempt_repo.list_for_user(user_id, limit=20)
        mfa_cred = self.mfa_repo.get_credential(user_id)
        return {
            "user": user,
            "profile": profile,
            "roles": roles,
            "effective_permissions": permissions,
            "scopes": scopes,
            "active_sessions": sessions,
            "recent_login_attempts": attempts,
            "mfa_enabled": bool(mfa_cred and mfa_cred.is_enabled),
        }

    def update_user(
        self,
        *,
        user_id: UUID,
        actor: AuthenticatedActor,
        full_name: str | None = None,
        preferred_language: str | None = None,
        organization_name: str | None = None,
        branch_name: str | None = None,
        department: str | None = None,
        designation: str | None = None,
        ip_address: str | None = None,
    ) -> User:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise NotFoundException(message="User not found.")
        self._assert_can_manage_target_user(user, actor)
        if full_name is not None:
            user.full_name = full_name.strip()
        if preferred_language is not None:
            user.preferred_language = preferred_language

        profile = self.user_repo.get_profile(user_id)
        if profile is not None:
            if organization_name is not None:
                profile.organization_name = organization_name
            if branch_name is not None:
                profile.branch_name = branch_name
            if department is not None:
                profile.department = department
            if designation is not None:
                profile.designation = designation
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="user.updated",
            ip_address=ip_address,
        )
        return user

    def activate_user(
        self, *, user_id: UUID, actor: AuthenticatedActor, ip_address: str | None = None
    ) -> User:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise NotFoundException(message="User not found.")
        self._assert_can_manage_target_user(user, actor)
        if user.status in {AccountStatus.INVITED.value, AccountStatus.PENDING_VERIFICATION.value}:
            raise ConflictException(
                message=(
                    "User must complete invitation acceptance or verification before activation."
                )
            )
        if user.status == AccountStatus.DEACTIVATED.value and self._is_target_super_admin(user):
            self._ensure_super_admin_capacity(exclude_user_id=user.id)
        user.status = AccountStatus.ACTIVE.value
        user.deactivated_at = None
        user.deactivation_reason = None
        user.locked_until = None
        user.failed_login_count = 0
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="user.activated",
            ip_address=ip_address,
        )
        return user

    def suspend_user(
        self,
        *,
        user_id: UUID,
        actor: AuthenticatedActor,
        reason: str,
        ip_address: str | None = None,
    ) -> User:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise NotFoundException(message="User not found.")
        self._assert_can_manage_target_user(user, actor)
        self._ensure_not_last_super_admin(user)

        user.status = AccountStatus.SUSPENDED.value
        user.deactivation_reason = reason
        self.db.flush()
        self.session_service.revoke_all_for_user(
            user.id, actor_id=actor.user.id, reason="account_suspended"
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="user.suspended",
            ip_address=ip_address,
            details={"reason": reason},
        )
        return user

    def deactivate_user(
        self,
        *,
        user_id: UUID,
        actor: AuthenticatedActor,
        reason: str,
        ip_address: str | None = None,
    ) -> User:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise NotFoundException(message="User not found.")
        self._assert_can_manage_target_user(user, actor)
        self._ensure_not_last_super_admin(user)

        user.status = AccountStatus.DEACTIVATED.value
        user.deactivated_at = utc_now()
        user.deactivation_reason = reason
        self.db.flush()
        self.session_service.revoke_all_for_user(
            user.id, actor_id=actor.user.id, reason="account_deactivated"
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="user.deactivated",
            ip_address=ip_address,
            details={"reason": reason},
        )
        return user

    def assign_roles(
        self,
        *,
        user_id: UUID,
        role_ids: list[UUID],
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> list:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise NotFoundException(message="User not found.")
        self._assert_can_manage_target_user(user, actor)

        roles = self.role_repo.get_by_ids(role_ids)
        if len(roles) != len(set(role_ids)):
            raise AppException(
                message="One or more specified roles do not exist.",
                code="INVALID_ROLES",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        self._validate_role_assignment_rules(
            account_category=user.account_category, roles=roles, actor=actor
        )

        # Protect last active Super Admin from losing Super Admin role,
        # and enforce the max-3 Super Admin cap when promoting a user.
        current_roles = self.role_repo.get_user_roles(user.id)
        had_super = any(r.slug == UserRole.SUPER_ADMIN.value for r in current_roles)
        will_have_super = any(r.slug == UserRole.SUPER_ADMIN.value for r in roles)
        if had_super and not will_have_super:
            self._ensure_not_last_super_admin(user)
        if not had_super and will_have_super and user.status != AccountStatus.DEACTIVATED.value:
            self._ensure_super_admin_capacity(exclude_user_id=user.id)

        self.role_repo.replace_user_roles(user.id, role_ids, assigned_by=actor.user.id)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="user.roles_assigned",
            ip_address=ip_address,
            details={"role_slugs": [r.slug for r in roles]},
        )
        return roles

    def update_scopes(
        self,
        *,
        user_id: UUID,
        scopes: list[tuple[str, str]],
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> list:
        user = self.user_repo.get_by_id(user_id)
        if user is None:
            raise NotFoundException(message="User not found.")
        self._assert_can_manage_target_user(user, actor)
        self._validate_scopes_grant(scopes, actor)
        updated = self.scope_repo.replace_user_scopes(user.id, scopes, created_by=actor.user.id)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user",
            target_entity_id=user.id,
            action="user.scopes_updated",
            ip_address=ip_address,
            details={"scopes": [{"scope_type": s[0], "scope_id": s[1]} for s in scopes]},
        )
        return updated

    def create_invitation(
        self,
        *,
        full_name: str,
        email: str | None,
        mobile_number: str | None,
        account_category: str,
        role_ids: list[UUID],
        scopes: list[dict[str, str]],
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> tuple[UserInvitation, str]:
        norm_email = normalize_email(email)
        norm_mobile = normalize_mobile(mobile_number)
        if not norm_email and not norm_mobile:
            raise AppException(
                message="Either email or mobile number is required for an invitation.",
                code="VALIDATION_ERROR",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        if norm_email and self.user_repo.get_by_email(norm_email):
            raise ConflictException(message="A user with this email already exists.")
        if norm_mobile and self.user_repo.get_by_mobile(norm_mobile):
            raise ConflictException(message="A user with this mobile number already exists.")

        roles = self.role_repo.get_by_ids(role_ids)
        if len(roles) != len(set(role_ids)) or not roles:
            raise AppException(
                message="At least one valid role must be assigned to an invitation.",
                code="INVALID_ROLES",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        self._validate_role_assignment_rules(
            account_category=account_category, roles=roles, actor=actor
        )
        if account_category == AccountCategory.PLATFORM_ADMIN.value or any(
            r.slug == UserRole.SUPER_ADMIN.value for r in roles
        ):
            self._ensure_super_admin_capacity()
        scope_pairs = [(str(s.get("scope_type", "")), str(s.get("scope_id", ""))) for s in scopes]
        self._validate_scopes_grant(scope_pairs, actor)

        raw_token = generate_opaque_token(32)
        invitation = UserInvitation(
            full_name=full_name.strip(),
            email=norm_email,
            mobile_number=norm_mobile,
            account_category=account_category,
            token_hash=hash_secret_token(raw_token, settings=self.settings),
            status=InvitationStatus.PENDING.value,
            role_ids=[str(r.id) for r in roles],
            scopes=scopes,
            expires_at=utc_now() + timedelta(hours=self.settings.INVITATION_EXPIRE_HOURS),
            invited_by=actor.user.id,
        )
        self.invitation_repo.create(invitation)
        if self.settings.NOTIFICATIONS_ENABLED:
            from app.integrations.notifications import NotificationClient

            NotificationClient(settings=self.settings).send_invitation_notification(
                full_name=invitation.full_name,
                email=invitation.email,
                mobile_number=invitation.mobile_number,
                raw_token=raw_token,
            )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user_invitation",
            target_entity_id=invitation.id,
            action="invitation.created",
            ip_address=ip_address,
            details={"account_category": account_category, "role_slugs": [r.slug for r in roles]},
        )
        return invitation, raw_token

    def revoke_invitation(
        self, *, invitation_id: UUID, actor: AuthenticatedActor, ip_address: str | None = None
    ) -> UserInvitation:
        inv = self.invitation_repo.get_by_id(invitation_id)
        if inv is None:
            raise NotFoundException(message="Invitation not found.")
        if inv.status != InvitationStatus.PENDING.value:
            raise ConflictException(message="Only pending invitations can be revoked.")
        if not actor.is_super_admin:
            inv_roles = self.role_repo.get_by_ids([UUID(rid) for rid in inv.role_ids])
            self._validate_role_assignment_rules(
                account_category=inv.account_category, roles=inv_roles, actor=actor
            )
            scope_pairs = [
                (str(s.get("scope_type", "")), str(s.get("scope_id", "")))
                for s in (inv.scopes or [])
            ]
            self._validate_scopes_grant(scope_pairs, actor)
        inv.status = InvitationStatus.REVOKED.value
        inv.revoked_by = actor.user.id
        inv.revoked_at = utc_now()
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="user_invitation",
            target_entity_id=inv.id,
            action="invitation.revoked",
            ip_address=ip_address,
        )
        return inv
