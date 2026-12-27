"""Role and permission administration API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.repositories.rbac_repo import PermissionRepository
from app.schemas.roles import (
    CreateRoleRequest,
    PermissionItemSchema,
    RoleItemSchema,
    UpdateRolePermissionsRequest,
    UpdateRoleRequest,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.role_service import RoleService

router = APIRouter(tags=["Roles & Permissions"])


def _to_role_schema(item: dict[str, object]) -> RoleItemSchema:
    role = item["role"]
    return RoleItemSchema(
        id=role.id,
        name=role.name,
        slug=role.slug,
        description=role.description,
        category=role.category,
        is_system=role.is_system,
        is_active=role.is_active,
        user_count=int(item["user_count"]),  # type: ignore[arg-type]
        permissions=[
            PermissionItemSchema(
                id=p.id,
                code=p.code,
                name=p.name,
                group_name=p.group_name,
                description=p.description,
                is_high_risk=p.is_high_risk,
                is_active_module=p.is_active_module,
            )
            for p in item["permissions"]  # type: ignore[attr-defined]
        ],
    )


@router.get("/roles", response_model=list[RoleItemSchema])
def list_roles(
    _: AuthenticatedActor = Depends(require_permissions("roles.read")),
    db: Session = Depends(get_db_session),
) -> list[RoleItemSchema]:
    items = RoleService(db).list_roles_with_counts()
    return [_to_role_schema(item) for item in items]


@router.post("/roles", response_model=RoleItemSchema, status_code=status.HTTP_201_CREATED)
def create_role(
    payload: CreateRoleRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("roles.create")),
    db: Session = Depends(get_db_session),
) -> RoleItemSchema:
    item = RoleService(db).create_role(
        name=payload.name,
        slug=payload.slug,
        description=payload.description,
        category=payload.category,
        permission_codes=payload.permission_codes,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_role_schema(item)


@router.get("/roles/{role_id}", response_model=RoleItemSchema)
def get_role(
    role_id: UUID,
    _: AuthenticatedActor = Depends(require_permissions("roles.read")),
    db: Session = Depends(get_db_session),
) -> RoleItemSchema:
    item = RoleService(db).get_role_detail(role_id)
    return _to_role_schema(item)


@router.patch("/roles/{role_id}")
def update_role(
    role_id: UUID,
    payload: UpdateRoleRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("roles.update")),
    db: Session = Depends(get_db_session),
) -> dict[str, str]:
    RoleService(db).update_role(
        role_id=role_id,
        name=payload.name,
        description=payload.description,
        is_active=payload.is_active,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "Role updated."}


@router.put("/roles/{role_id}/permissions", response_model=list[PermissionItemSchema])
def update_role_permissions(
    role_id: UUID,
    payload: UpdateRolePermissionsRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("roles.update")),
    db: Session = Depends(get_db_session),
) -> list[PermissionItemSchema]:
    perms = RoleService(db).update_role_permissions(
        role_id=role_id,
        permission_codes=payload.permission_codes,
        actor=actor,
        ip_address=request.client.host if request.client else None,
    )
    return [
        PermissionItemSchema(
            id=p.id,
            code=p.code,
            name=p.name,
            group_name=p.group_name,
            description=p.description,
            is_high_risk=p.is_high_risk,
            is_active_module=p.is_active_module,
        )
        for p in perms
    ]


@router.get("/permissions", response_model=list[PermissionItemSchema])
def list_permissions(
    _: AuthenticatedActor = Depends(require_permissions("permissions.read")),
    db: Session = Depends(get_db_session),
) -> list[PermissionItemSchema]:
    perms = PermissionRepository(db).list_all()
    return [
        PermissionItemSchema(
            id=p.id,
            code=p.code,
            name=p.name,
            group_name=p.group_name,
            description=p.description,
            is_high_risk=p.is_high_risk,
            is_active_module=p.is_active_module,
        )
        for p in perms
    ]
