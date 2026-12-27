"""API endpoints for delivery dispatch routes, stops, and driver portal."""

from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.logistics import (
    DeliveryRouteCreateRequest,
    DeliveryRouteResponse,
    DeliveryRouteUpdateRequest,
    DeliveryStopCreateRequest,
    DeliveryStopResponse,
    DispatchSummaryResponse,
    DriverOptionResponse,
    RouteLoadSummaryResponse,
    RouteStatusUpdateRequest,
    StopStatusUpdateRequest,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.logistics_service import LogisticsService

router = APIRouter(prefix="/dispatch", tags=["Dispatch & Delivery"])


@router.get("/summary", response_model=DispatchSummaryResponse)
def get_dispatch_summary(
    _: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> DispatchSummaryResponse:
    return LogisticsService(db).get_summary()


@router.get("/drivers", response_model=list[DriverOptionResponse])
def list_driver_options(
    _: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> list[DriverOptionResponse]:
    return LogisticsService(db).list_drivers()


@router.get("/routes", response_model=list[DeliveryRouteResponse])
def list_routes(
    _: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> list[DeliveryRouteResponse]:
    return LogisticsService(db).list_routes()


@router.post("/routes", response_model=DeliveryRouteResponse, status_code=status.HTTP_201_CREATED)
def create_route(
    payload: DeliveryRouteCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> DeliveryRouteResponse:
    return LogisticsService(db).create_route(payload, actor=actor)


@router.get("/driver/my-routes", response_model=list[DeliveryRouteResponse])
def list_my_driver_routes(
    actor: AuthenticatedActor = Depends(require_permissions("deliveries.update")),
    db: Session = Depends(get_db_session),
) -> list[DeliveryRouteResponse]:
    return LogisticsService(db).list_routes(driver_user_id=actor.user.id)


@router.patch("/routes/{route_id}", response_model=DeliveryRouteResponse)
def update_route(
    route_id: UUID,
    payload: DeliveryRouteUpdateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> DeliveryRouteResponse:
    return LogisticsService(db).update_route(route_id, payload, actor)


@router.get("/routes/{route_id}/load-summary", response_model=RouteLoadSummaryResponse)
def get_route_load_summary(
    route_id: UUID,
    _: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> RouteLoadSummaryResponse:
    return LogisticsService(db).get_route_load_summary(route_id)


@router.post(
    "/routes/{route_id}/stops",
    response_model=DeliveryStopResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_stop_to_route(
    route_id: UUID,
    payload: DeliveryStopCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> DeliveryStopResponse:
    return LogisticsService(db).add_stop_to_route(route_id, payload, actor)


@router.delete(
    "/routes/{route_id}/stops/{stop_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_stop_from_route(
    route_id: UUID,
    stop_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("logistics.manage")),
    db: Session = Depends(get_db_session),
) -> None:
    LogisticsService(db).remove_stop_from_route(route_id, stop_id, actor)


@router.patch("/routes/{route_id}/status", response_model=DeliveryRouteResponse)
def update_route_status(
    route_id: UUID,
    payload: RouteStatusUpdateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("deliveries.update")),
    db: Session = Depends(get_db_session),
) -> DeliveryRouteResponse:
    return LogisticsService(db).update_route_status(route_id, payload, actor)


@router.patch("/stops/{stop_id}/status", response_model=DeliveryStopResponse)
def update_stop_status(
    stop_id: UUID,
    payload: StopStatusUpdateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("deliveries.update")),
    db: Session = Depends(get_db_session),
) -> DeliveryStopResponse:
    return LogisticsService(db).update_stop_status(stop_id, payload, actor)
