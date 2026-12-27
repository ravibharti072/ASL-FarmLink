"""API endpoints for warehouse inventory and stock movements."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.warehouse import (
    InventoryItemResponse,
    StockMovementCreateRequest,
    StockMovementResponse,
    WarehouseSummaryResponse,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.warehouse_service import WarehouseService

router = APIRouter(prefix="/warehouse", tags=["Warehouse & Inventory"])


@router.get("/summary", response_model=WarehouseSummaryResponse)
def get_warehouse_summary(
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> WarehouseSummaryResponse:
    return WarehouseService(db).get_summary()


@router.get("/inventory", response_model=list[InventoryItemResponse])
def list_inventory(
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> list[InventoryItemResponse]:
    return WarehouseService(db).list_inventory()


@router.get("/movements", response_model=list[StockMovementResponse])
def list_stock_movements(
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> list[StockMovementResponse]:
    return WarehouseService(db).list_movements()


@router.post(
    "/movements",
    response_model=StockMovementResponse,
    status_code=status.HTTP_201_CREATED,
)
def record_stock_movement(
    payload: StockMovementCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("inventory.manage")),
    db: Session = Depends(get_db_session),
) -> StockMovementResponse:
    return WarehouseService(db).record_movement(payload, actor)
