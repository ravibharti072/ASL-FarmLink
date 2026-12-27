"""API endpoints for packaging materials and holder-based movement ledger."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.packaging import (
    PackagingHolderBalanceResponse,
    PackagingMaterialCreateRequest,
    PackagingMaterialResponse,
    PackagingMaterialUpdateRequest,
    PackagingMovementCreateRequest,
    PackagingMovementResponse,
    PackagingSummaryResponse,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.packaging_service import PackagingService

router = APIRouter(prefix="/packaging", tags=["Packaging Materials"])


@router.get("/summary", response_model=PackagingSummaryResponse)
def get_packaging_summary(
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> PackagingSummaryResponse:
    return PackagingService(db).get_summary()


@router.get("/materials", response_model=list[PackagingMaterialResponse])
def list_packaging_materials(
    active_only: bool = Query(default=False),
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> list[PackagingMaterialResponse]:
    return PackagingService(db).list_materials(active_only=active_only)


@router.post(
    "/materials",
    response_model=PackagingMaterialResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_packaging_material(
    payload: PackagingMaterialCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("inventory.manage")),
    db: Session = Depends(get_db_session),
) -> PackagingMaterialResponse:
    return PackagingService(db).create_material(payload, actor)


@router.patch("/materials/{material_id}", response_model=PackagingMaterialResponse)
def update_packaging_material(
    material_id: UUID,
    payload: PackagingMaterialUpdateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("inventory.manage")),
    db: Session = Depends(get_db_session),
) -> PackagingMaterialResponse:
    return PackagingService(db).update_material(material_id, payload, actor)


@router.get("/balances", response_model=list[PackagingHolderBalanceResponse])
def list_packaging_holder_balances(
    material_id: UUID | None = Query(default=None),
    holder_type: str | None = Query(default=None),
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> list[PackagingHolderBalanceResponse]:
    return PackagingService(db).list_holder_balances(
        material_id=material_id,
        holder_type=holder_type,
    )


@router.get("/movements", response_model=list[PackagingMovementResponse])
def list_packaging_movements(
    material_id: UUID | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> list[PackagingMovementResponse]:
    return PackagingService(db).list_movements(material_id=material_id, limit=limit)


@router.post(
    "/movements",
    response_model=PackagingMovementResponse,
    status_code=status.HTTP_201_CREATED,
)
def record_packaging_movement(
    payload: PackagingMovementCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("inventory.manage")),
    db: Session = Depends(get_db_session),
) -> PackagingMovementResponse:
    return PackagingService(db).record_movement(payload, actor)
