"""User administration and staff invitation API endpoints."""

import math
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.auth import ScopeItem
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.users import (
    AssignUserRolesRequest,
    CreateInvitationRequest,
    CreateUserRequest,
    InvitationResponse,
    LoginAttemptItemSchema,
    RoleBadgeSchema,
    UpdateUserScopesRequest,
    UserDetailResponse,
    UserLimitsResponse,
    UserListItemSchema,
    UserStatusActionRequest,
    UserUpdateRequest,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.user_service import UserService

router = APIRouter(prefix="/users", tags=["User Administration"])


@router.get("", response_model=PaginatedResponse[UserListItemSchema])
def list_users(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    account_status: str | None = Query(default=None, alias="status"),
    role_id: UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> PaginatedResponse[UserListItemSchema]:
    offset = (page - 1) * page_size
    rows, total = UserService(db, settings=settings).list_users(
        search=search,
        category=category,
        status_filter=account_status,
        role_id=role_id,
        offset=offset,
        limit=page_size,
    )
    items = [
        UserListItemSchema(
            id=r["user"].id,
            full_name=r["user"].full_name,
            email=r["user"].email,
            mobile_number=r["user"].mobile_number,
            account_category=r["user"].account_category,
            status=r["user"].status,
            preferred_language=r["user"].preferred_language,
            mfa_enabled=bool(r["mfa_enabled"]),
            last_login_at=r["user"].last_login_at,
            created_at=r["user"].created_at,
            roles=[
                RoleBadgeSchema(id=role.id, name=role.name, slug=role.slug, category=role.category)
                for role in r["roles"]
            ],
        )
        for r in rows
    ]
    return PaginatedResponse(
        data=items,
        meta=PaginatedMeta(
            page=page,
            page_size=page_size,
            total_items=total,
            total_pages=max(1, math.ceil(total / page_size)),
        ),
    )


@router.get("/limits", response_model=UserLimitsResponse)
def get_user_limits(
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> UserLimitsResponse:
    return UserLimitsResponse(**UserService(db, settings=settings).get_limits())


@router.post("", response_model=UserListItemSchema, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: CreateUserRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.create")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> UserListItemSchema:
    result = UserService(db, settings=settings).create_user(
        full_name=payload.full_name,
        email=payload.email,
        mobile_number=payload.mobile_number,
        password=payload.password,
        account_category=payload.account_category,
        preferred_language=payload.preferred_language,
        role_ids=payload.role_ids,
        department=payload.department,
        designation=payload.designation,
        linked_customer_id=payload.linked_customer_id,
        linked_farmer_id=payload.linked_farmer_id,
        linked_employee_id=payload.linked_employee_id,
        scopes=[(s.scope_type, s.scope_id) for s in payload.scopes],
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    user = result["user"]
    roles = result["roles"]
    return UserListItemSchema(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        mobile_number=user.mobile_number,
        account_category=user.account_category,
        status=user.status,
        preferred_language=user.preferred_language,
        mfa_enabled=bool(result["mfa_enabled"]),
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        roles=[
            RoleBadgeSchema(id=role.id, name=role.name, slug=role.slug, category=role.category)
            for role in roles
        ],
    )


@router.get("/invitations", response_model=PaginatedResponse[InvitationResponse])
def list_invitations(
    invitation_status: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> PaginatedResponse[InvitationResponse]:
    offset = (page - 1) * page_size
    invs, total = UserService(db, settings=settings).invitation_repo.list_invitations(
        status=invitation_status, offset=offset, limit=page_size
    )
    return PaginatedResponse(
        data=[
            InvitationResponse(
                id=i.id,
                full_name=i.full_name,
                email=i.email,
                mobile_number=i.mobile_number,
                account_category=i.account_category,
                status=i.status,
                role_ids=list(i.role_ids),
                expires_at=i.expires_at,
                created_at=i.created_at,
                accepted_at=i.accepted_at,
            )
            for i in invs
        ],
        meta=PaginatedMeta(
            page=page,
            page_size=page_size,
            total_items=total,
            total_pages=max(1, math.ceil(total / page_size)),
        ),
    )


@router.post(
    "/invitations",
    response_model=InvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_invitation(
    payload: CreateInvitationRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.create")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> InvitationResponse:
    inv, raw_token = UserService(db, settings=settings).create_invitation(
        full_name=payload.full_name,
        email=payload.email,
        mobile_number=payload.mobile_number,
        account_category=payload.account_category,
        role_ids=payload.role_ids,
        scopes=[s.model_dump() for s in payload.scopes],
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return InvitationResponse(
        id=inv.id,
        full_name=inv.full_name,
        email=inv.email,
        mobile_number=inv.mobile_number,
        account_category=inv.account_category,
        status=inv.status,
        role_ids=list(inv.role_ids),
        expires_at=inv.expires_at,
        created_at=inv.created_at,
        accepted_at=inv.accepted_at,
        # Returned once to the issuing admin only when no external notification provider is enabled
        invitation_token=(
            None if (settings.is_production and settings.NOTIFICATIONS_ENABLED) else raw_token
        ),
    )


@router.post("/invitations/{invitation_id}/revoke", response_model=InvitationResponse)
def revoke_invitation(
    invitation_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.create")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> InvitationResponse:
    inv = UserService(db, settings=settings).revoke_invitation(
        invitation_id=invitation_id,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return InvitationResponse(
        id=inv.id,
        full_name=inv.full_name,
        email=inv.email,
        mobile_number=inv.mobile_number,
        account_category=inv.account_category,
        status=inv.status,
        role_ids=list(inv.role_ids),
        expires_at=inv.expires_at,
        created_at=inv.created_at,
        accepted_at=inv.accepted_at,
    )


@router.get("/{user_id}", response_model=UserDetailResponse)
def get_user_detail(
    user_id: UUID,
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> UserDetailResponse:
    d = UserService(db, settings=settings).get_user_detail(user_id)
    user = d["user"]
    profile = d["profile"]
    return UserDetailResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        mobile_number=user.mobile_number,
        account_category=user.account_category,
        status=user.status,
        preferred_language=user.preferred_language,
        email_verified=user.email_verified,
        mobile_verified=user.mobile_verified,
        is_mfa_enforced=user.is_mfa_enforced,
        mfa_enabled=bool(d["mfa_enabled"]),
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        deactivated_at=user.deactivated_at,
        deactivation_reason=user.deactivation_reason,
        organization_name=profile.organization_name if profile else None,
        branch_name=profile.branch_name if profile else None,
        department=profile.department if profile else None,
        designation=profile.designation if profile else None,
        roles=[
            RoleBadgeSchema(id=r.id, name=r.name, slug=r.slug, category=r.category)
            for r in d["roles"]
        ],
        effective_permissions=list(d["effective_permissions"]),
        scopes=[ScopeItem(scope_type=s.scope_type, scope_id=s.scope_id) for s in d["scopes"]],
        active_sessions_count=len(d["active_sessions"]),
        recent_login_attempts=[
            LoginAttemptItemSchema(
                id=a.id,
                auth_method=a.auth_method,
                success=a.success,
                failure_reason=a.failure_reason,
                ip_address=a.ip_address,
                created_at=a.created_at,
            )
            for a in d["recent_login_attempts"]
        ],
    )


@router.patch("/{user_id}")
def update_user(
    user_id: UUID,
    payload: UserUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.update")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    UserService(db, settings=settings).update_user(
        user_id=user_id,
        actor=actor,
        full_name=payload.full_name,
        preferred_language=payload.preferred_language,
        organization_name=payload.organization_name,
        branch_name=payload.branch_name,
        department=payload.department,
        designation=payload.designation,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "User updated successfully."}


@router.post("/{user_id}/activate")
def activate_user(
    user_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.update")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    UserService(db, settings=settings).activate_user(
        user_id=user_id,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "User activated."}


@router.post("/{user_id}/suspend")
def suspend_user(
    user_id: UUID,
    payload: UserStatusActionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.deactivate")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    UserService(db, settings=settings).suspend_user(
        user_id=user_id,
        actor=actor,
        reason=payload.reason,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "User suspended."}


@router.post("/{user_id}/deactivate")
def deactivate_user(
    user_id: UUID,
    payload: UserStatusActionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.deactivate")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    UserService(db, settings=settings).deactivate_user(
        user_id=user_id,
        actor=actor,
        reason=payload.reason,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "User deactivated."}


@router.get("/{user_id}/roles", response_model=list[RoleBadgeSchema])
def get_user_roles(
    user_id: UUID,
    _: AuthenticatedActor = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> list[RoleBadgeSchema]:
    roles = UserService(db, settings=settings).role_repo.get_user_roles(user_id)
    return [RoleBadgeSchema(id=r.id, name=r.name, slug=r.slug, category=r.category) for r in roles]


@router.put("/{user_id}/roles", response_model=list[RoleBadgeSchema])
def assign_user_roles(
    user_id: UUID,
    payload: AssignUserRolesRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("roles.assign")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> list[RoleBadgeSchema]:
    roles = UserService(db, settings=settings).assign_roles(
        user_id=user_id,
        role_ids=payload.role_ids,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return [RoleBadgeSchema(id=r.id, name=r.name, slug=r.slug, category=r.category) for r in roles]


@router.put("/{user_id}/scopes", response_model=list[ScopeItem])
def update_user_scopes(
    user_id: UUID,
    payload: UpdateUserScopesRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("users.update")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> list[ScopeItem]:
    updated = UserService(db, settings=settings).update_scopes(
        user_id=user_id,
        scopes=[(s.scope_type, s.scope_id) for s in payload.scopes],
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return [ScopeItem(scope_type=s.scope_type, scope_id=s.scope_id) for s in updated]


@router.post("/{user_id}/sessions/revoke")
def revoke_user_sessions(
    user_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("users.sessions.revoke")),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    service = UserService(db, settings=settings)
    target = service.user_repo.get_by_id(user_id)
    if target is None:
        from app.core.exceptions import NotFoundException

        raise NotFoundException(message="User not found.")
    service._assert_can_manage_target_user(target, actor)
    count = service.session_service.revoke_all_for_user(
        user_id, actor_id=actor.user.id, reason="admin_revoked"
    )
    return {"message": "User sessions revoked.", "revoked_count": count}
