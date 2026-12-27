"""API router for Demand Consolidation and Farmer Procurement (MVP)."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException
from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.common import PaginatedResponse
from app.schemas.procurement import (
    DemandAdjustmentUpsertRequest,
    DemandConsolidationResponse,
    FarmerCandidateResponse,
    FarmerResponseRecordRequest,
    PurchaseOrderCreateRequest,
    PurchaseOrderDetailResponse,
    PurchaseOrderSummaryResponse,
    PurchaseOrderTransitionRequest,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.procurement_service import ProcurementService
from app.utils.datetime import to_business_timezone, utc_now

router = APIRouter(prefix="/procurement", tags=["Demand & Farmer Procurement"])


def _require_internal_procurement_read(
    actor: AuthenticatedActor = Depends(require_permissions("procurement.read")),
) -> AuthenticatedActor:
    if not AuthorizationPolicyService.is_internal_actor(actor):
        raise ForbiddenException(
            message="Staff procurement endpoints are restricted to internal staff."
        )
    return actor


@router.get("/demand", response_model=DemandConsolidationResponse)
def get_daily_demand(
    target_date: date | None = Query(default=None),
    _: AuthenticatedActor = Depends(_require_internal_procurement_read),
    db: Session = Depends(get_db_session),
) -> DemandConsolidationResponse:
    resolved_date = target_date or to_business_timezone(utc_now()).date()
    return ProcurementService(db).get_daily_demand(resolved_date)


@router.put("/demand/adjust", response_model=DemandConsolidationResponse)
def adjust_daily_demand(
    payload: DemandAdjustmentUpsertRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("procurement.manage")),
    db: Session = Depends(get_db_session),
) -> DemandConsolidationResponse:
    return ProcurementService(db).upsert_demand_adjustment(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/farmer-candidates", response_model=list[FarmerCandidateResponse])
def list_farmer_candidates(
    product_id: UUID = Query(...),
    _: AuthenticatedActor = Depends(_require_internal_procurement_read),
    db: Session = Depends(get_db_session),
) -> list[FarmerCandidateResponse]:
    return ProcurementService(db).get_farmer_candidates(product_id)


@router.get("/purchase-orders", response_model=PaginatedResponse[PurchaseOrderSummaryResponse])
def list_purchase_orders(
    farmer_id: UUID | None = Query(default=None),
    demand_date: date | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    farmer_response: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: AuthenticatedActor = Depends(_require_internal_procurement_read),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[PurchaseOrderSummaryResponse]:
    return ProcurementService(db).list_purchase_orders(
        farmer_id=farmer_id,
        demand_date=demand_date,
        status_filter=status_filter,
        farmer_response=farmer_response,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/purchase-orders",
    response_model=PurchaseOrderDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_purchase_order(
    payload: PurchaseOrderCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("procurement.manage")),
    db: Session = Depends(get_db_session),
) -> PurchaseOrderDetailResponse:
    service = ProcurementService(db)
    po = service.create_purchase_order(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return service.to_detail_response(po)


@router.get("/purchase-orders/{po_id}", response_model=PurchaseOrderDetailResponse)
def get_purchase_order(
    po_id: UUID,
    _: AuthenticatedActor = Depends(_require_internal_procurement_read),
    db: Session = Depends(get_db_session),
) -> PurchaseOrderDetailResponse:
    return ProcurementService(db).get_po_detail(po_id)


@router.post(
    "/purchase-orders/{po_id}/farmer-response",
    response_model=PurchaseOrderDetailResponse,
)
def record_farmer_response(
    po_id: UUID,
    payload: FarmerResponseRecordRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("procurement.manage")),
    db: Session = Depends(get_db_session),
) -> PurchaseOrderDetailResponse:
    service = ProcurementService(db)
    po = service.record_farmer_response(
        po_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return service.to_detail_response(po)


@router.post(
    "/purchase-orders/{po_id}/transition",
    response_model=PurchaseOrderDetailResponse,
)
def transition_purchase_order(
    po_id: UUID,
    payload: PurchaseOrderTransitionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("procurement.manage")),
    db: Session = Depends(get_db_session),
) -> PurchaseOrderDetailResponse:
    service = ProcurementService(db)
    po = service.transition_po_status(
        po_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return service.to_detail_response(po)
