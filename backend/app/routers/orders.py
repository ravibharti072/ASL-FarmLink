"""API router for Customer Portal and Order Management (MVP)."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException
from app.dependencies.auth import require_authenticated_actor, require_permissions
from app.dependencies.db import get_db_session
from app.schemas.common import PaginatedResponse
from app.schemas.order import (
    CustomerPortalProfileResponse,
    CustomerPortalProfileUpdateRequest,
    DailyOrderSummaryResponse,
    OrderCreateRequest,
    OrderDetailResponse,
    OrderStatusTransitionRequest,
    OrderSummaryItemResponse,
    OrderUpdatePendingRequest,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.order_service import OrderService
from app.utils.datetime import to_business_timezone, utc_now

router = APIRouter(tags=["Customer Portal & Orders"])


@router.get("/customer-portal/profile", response_model=CustomerPortalProfileResponse)
def get_customer_portal_profile(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> CustomerPortalProfileResponse:
    return OrderService(db).get_customer_portal_profile(actor)


@router.patch("/customer-portal/profile", response_model=CustomerPortalProfileResponse)
def update_customer_portal_profile(
    payload: CustomerPortalProfileUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> CustomerPortalProfileResponse:
    return OrderService(db).update_customer_portal_profile(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/orders", response_model=PaginatedResponse[OrderSummaryItemResponse])
def list_orders(
    customer_id: UUID | None = Query(default=None),
    delivery_date: date | None = Query(default=None),
    source: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    actor: AuthenticatedActor = Depends(require_permissions("orders.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[OrderSummaryItemResponse]:
    return OrderService(db).list_orders(
        actor,
        customer_id=customer_id,
        delivery_date=delivery_date,
        source=source,
        status_filter=status_filter,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.get("/orders/daily-summary", response_model=DailyOrderSummaryResponse)
def get_daily_order_summary(
    target_date: date | None = Query(default=None),
    actor: AuthenticatedActor = Depends(require_permissions("orders.read")),
    db: Session = Depends(get_db_session),
) -> DailyOrderSummaryResponse:
    if not AuthorizationPolicyService.is_internal_actor(actor):
        raise ForbiddenException(
            message="Daily order summary is restricted to internal staff."
        )
    resolved_date = target_date or to_business_timezone(utc_now()).date()
    return OrderService(db).get_daily_summary(resolved_date)


@router.post("/orders", response_model=OrderDetailResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("orders.create")),
    db: Session = Depends(get_db_session),
) -> OrderDetailResponse:
    service = OrderService(db)
    order = service.create_order(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return service.to_detail_response(order)


@router.get("/orders/{order_id}", response_model=OrderDetailResponse)
def get_order(
    order_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("orders.read")),
    db: Session = Depends(get_db_session),
) -> OrderDetailResponse:
    return OrderService(db).get_order_detail(order_id, actor)


@router.patch("/orders/{order_id}", response_model=OrderDetailResponse)
def update_pending_order(
    order_id: UUID,
    payload: OrderUpdatePendingRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("orders.update")),
    db: Session = Depends(get_db_session),
) -> OrderDetailResponse:
    service = OrderService(db)
    order = service.update_pending_order(
        order_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return service.to_detail_response(order)


@router.post("/orders/{order_id}/transition", response_model=OrderDetailResponse)
def transition_order_status(
    order_id: UUID,
    payload: OrderStatusTransitionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> OrderDetailResponse:
    service = OrderService(db)
    order = service.transition_status(
        order_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return service.to_detail_response(order)
