"""API router for Farmer Portal (MVP) and optional farmer portal login provisioning."""

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_authenticated_actor, require_permissions
from app.dependencies.db import get_db_session
from app.schemas.farmer import (
    ProduceAvailabilityCreateRequest,
    ProduceAvailabilityResponse,
    ProduceAvailabilityUpdateRequest,
)
from app.schemas.packaging import PackagingHolderBalanceResponse
from app.schemas.packing import PackingTaskResponse
from app.schemas.procurement import (
    FarmerResponseRecordRequest,
    PurchaseOrderDetailResponse,
    PurchaseOrderSummaryResponse,
)
from app.schemas.whatsapp import FarmerAccountProvisionRequest, FarmerPortalProfileResponse
from app.services.authorization_service import AuthenticatedActor
from app.services.farmer_portal_service import FarmerPortalService

router = APIRouter(tags=["Farmer Portal"])


@router.post(
    "/farmers/{farmer_id}/account",
    response_model=FarmerPortalProfileResponse,
)
def provision_farmer_portal_account(
    farmer_id: UUID,
    payload: FarmerAccountProvisionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> FarmerPortalProfileResponse:
    return FarmerPortalService(db).provision_farmer_account(
        farmer_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/farmer-portal/profile", response_model=FarmerPortalProfileResponse)
def get_farmer_portal_profile(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> FarmerPortalProfileResponse:
    return FarmerPortalService(db).get_profile(actor)


@router.get("/farmer-portal/purchase-orders", response_model=list[PurchaseOrderSummaryResponse])
def list_farmer_purchase_orders(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> list[PurchaseOrderSummaryResponse]:
    return FarmerPortalService(db).list_purchase_orders(actor)


@router.get("/farmer-portal/purchase-orders/{po_id}", response_model=PurchaseOrderDetailResponse)
def get_farmer_purchase_order(
    po_id: UUID,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> PurchaseOrderDetailResponse:
    return FarmerPortalService(db).get_purchase_order(po_id, actor)


@router.post(
    "/farmer-portal/purchase-orders/{po_id}/respond",
    response_model=PurchaseOrderDetailResponse,
)
def respond_to_farmer_purchase_order(
    po_id: UUID,
    payload: FarmerResponseRecordRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> PurchaseOrderDetailResponse:
    return FarmerPortalService(db).respond_to_purchase_order(
        po_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/farmer-portal/availability", response_model=list[ProduceAvailabilityResponse])
def list_farmer_portal_availability(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> list[ProduceAvailabilityResponse]:
    return FarmerPortalService(db).list_availabilities(actor)


@router.post(
    "/farmer-portal/availability",
    response_model=ProduceAvailabilityResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_farmer_portal_availability(
    payload: ProduceAvailabilityCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> ProduceAvailabilityResponse:
    return FarmerPortalService(db).add_availability(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.patch(
    "/farmer-portal/availability/{availability_id}",
    response_model=ProduceAvailabilityResponse,
)
def update_farmer_portal_availability(
    availability_id: UUID,
    payload: ProduceAvailabilityUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> ProduceAvailabilityResponse:
    return FarmerPortalService(db).update_availability(
        availability_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/farmer-portal/packing-tasks", response_model=list[PackingTaskResponse])
def list_farmer_packing_tasks(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> list[PackingTaskResponse]:
    return FarmerPortalService(db).list_packing_tasks(actor)


@router.post(
    "/farmer-portal/packing-tasks/{task_id}/mark-packed",
    response_model=PackingTaskResponse,
)
def mark_farmer_packing_task_packed(
    task_id: UUID,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> PackingTaskResponse:
    return FarmerPortalService(db).mark_packing_task_packed(task_id, actor)


@router.get(
    "/farmer-portal/packaging-balances",
    response_model=list[PackagingHolderBalanceResponse],
)
def list_farmer_packaging_balances(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> list[PackagingHolderBalanceResponse]:
    return FarmerPortalService(db).list_packaging_balances(actor)
