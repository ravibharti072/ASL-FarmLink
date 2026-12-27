"""Business logic for delivery dispatch routes, stops, and driver portal."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ForbiddenException, NotFoundException
from app.models.customer import Customer
from app.models.logistics import DeliveryRoute, DeliveryStop, RouteStatus, StopStatus
from app.models.order import Order, OrderStatus, OrderStatusHistory
from app.repositories.logistics_repo import LogisticsRepository
from app.schemas.logistics import (
    DeliveryRouteCreateRequest,
    DeliveryRouteResponse,
    DeliveryRouteUpdateRequest,
    DeliveryStopCreateRequest,
    DeliveryStopResponse,
    DispatchSummaryResponse,
    DriverOptionResponse,
    RouteLoadItemResponse,
    RouteLoadSummaryResponse,
    RouteStatusUpdateRequest,
    StopStatusUpdateRequest,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.utils.datetime import to_business_timezone, utc_now

_ROUTE_TRANSITIONS: dict[str, set[str]] = {
    RouteStatus.PLANNED.value: {
        RouteStatus.DISPATCHED.value,
        RouteStatus.CANCELLED.value,
    },
    RouteStatus.DISPATCHED.value: {
        RouteStatus.IN_TRANSIT.value,
        RouteStatus.COMPLETED.value,
        RouteStatus.CANCELLED.value,
    },
    RouteStatus.IN_TRANSIT.value: {
        RouteStatus.COMPLETED.value,
        RouteStatus.CANCELLED.value,
    },
    RouteStatus.COMPLETED.value: set(),
    RouteStatus.CANCELLED.value: set(),
}

_STOP_TRANSITIONS: dict[str, set[str]] = {
    StopStatus.PENDING.value: {
        StopStatus.OUT_FOR_DELIVERY.value,
        StopStatus.DELIVERED.value,
        StopStatus.FAILED.value,
    },
    StopStatus.OUT_FOR_DELIVERY.value: {
        StopStatus.DELIVERED.value,
        StopStatus.FAILED.value,
    },
    StopStatus.FAILED.value: {
        StopStatus.OUT_FOR_DELIVERY.value,
        StopStatus.DELIVERED.value,
    },
    StopStatus.DELIVERED.value: set(),
}


def _to_stop_response(stop: DeliveryStop) -> DeliveryStopResponse:
    return DeliveryStopResponse(
        id=stop.id,
        route_id=stop.route_id,
        order_id=stop.order_id,
        customer_id=stop.customer_id,
        stop_sequence=stop.stop_sequence,
        contact_name=stop.contact_name,
        contact_phone=stop.contact_phone,
        address_snapshot=stop.address_snapshot,
        status=stop.status,
        recipient_name=stop.recipient_name,
        pod_notes=stop.pod_notes,
        crates_dispatched=stop.crates_dispatched,
        crates_returned=stop.crates_returned,
        cod_expected_amount=stop.cod_expected_amount,
        cod_collected_amount=stop.cod_collected_amount,
        delivered_at=stop.delivered_at,
    )


def _to_route_response(route: DeliveryRoute) -> DeliveryRouteResponse:
    return DeliveryRouteResponse(
        id=route.id,
        route_code=route.route_code,
        delivery_date=route.delivery_date,
        driver_user_id=route.driver_user_id,
        driver_name=route.driver_name,
        driver_phone=route.driver_phone,
        vehicle_number=route.vehicle_number,
        status=route.status,
        notes=route.notes,
        cancellation_reason=route.cancellation_reason,
        dispatched_at=route.dispatched_at,
        completed_at=route.completed_at,
        stops=[_to_stop_response(s) for s in route.stops],
        created_at=route.created_at,
    )


class LogisticsService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = LogisticsRepository(db)
        self.audit = AuditService(db)

    def get_summary(self) -> DispatchSummaryResponse:
        routes = self.repo.list_routes()
        today = to_business_timezone(utc_now()).date()
        routes_today = [r for r in routes if r.delivery_date == today]
        active = [
            r
            for r in routes
            if r.status in {RouteStatus.DISPATCHED.value, RouteStatus.IN_TRANSIT.value}
        ]
        delivered_today = sum(
            1
            for r in routes_today
            for s in r.stops
            if s.status == StopStatus.DELIVERED.value
        )
        pending_today = sum(
            1
            for r in routes_today
            for s in r.stops
            if s.status in {StopStatus.PENDING.value, StopStatus.OUT_FOR_DELIVERY.value}
        )
        return DispatchSummaryResponse(
            routes_today=len(routes_today),
            active_routes=len(active),
            stops_delivered_today=delivered_today,
            stops_pending_today=pending_today,
        )

    def list_routes(self, *, driver_user_id: UUID | None = None) -> list[DeliveryRouteResponse]:
        return [_to_route_response(r) for r in self.repo.list_routes(driver_user_id=driver_user_id)]

    def list_drivers(self) -> list[DriverOptionResponse]:
        return [
            DriverOptionResponse(
                id=u.id,
                full_name=u.full_name,
                mobile_number=u.mobile_number,
                email=u.email,
            )
            for u in self.repo.list_driver_users()
        ]

    def _validate_driver_user(self, driver_user_id: UUID) -> UUID:
        from app.models.identity import AccountCategory, AccountStatus, User

        drv = self.db.get(User, driver_user_id)
        if (
            drv is None
            or drv.status != AccountStatus.ACTIVE.value
            or drv.account_category != AccountCategory.DRIVER.value
        ):
            raise AppException(
                message="Selected account must be an active driver user.",
                code="INVALID_DRIVER",
                status_code=400,
            )
        return drv.id

    def _build_stop(
        self, stop_in: DeliveryStopCreateRequest, default_sequence: int
    ) -> DeliveryStop:
        if stop_in.customer_id is not None and self.db.get(Customer, stop_in.customer_id) is None:
            raise NotFoundException(message="Referenced customer not found.")
        cod_expected = stop_in.cod_expected_amount
        if stop_in.order_id is not None:
            from sqlalchemy import select

            order = self.db.get(Order, stop_in.order_id)
            if (
                order is None
                or order.deleted_at is not None
                or order.status == OrderStatus.CANCELLED.value
            ):
                raise AppException(
                    message="Referenced order does not exist or is cancelled.",
                    code="INVALID_ORDER",
                    status_code=400,
                )
            if stop_in.customer_id is not None and order.customer_id != stop_in.customer_id:
                raise AppException(
                    message="Order does not belong to the specified customer.",
                    code="ORDER_CUSTOMER_MISMATCH",
                    status_code=400,
                )
            existing_stop = self.db.scalar(
                select(DeliveryStop.id)
                .join(DeliveryRoute, DeliveryStop.route_id == DeliveryRoute.id)
                .where(
                    DeliveryStop.order_id == stop_in.order_id,
                    DeliveryRoute.status != RouteStatus.CANCELLED.value,
                )
            )
            if existing_stop is not None:
                raise AppException(
                    message="Order is already assigned to another active delivery route.",
                    code="ORDER_ALREADY_ASSIGNED",
                    status_code=400,
                )
            if (
                cod_expected == Decimal("0.00")
                and order.payment_method == "cash"
                and order.payment_status != "paid"
            ):
                cod_expected = order.total_amount

        return DeliveryStop(
            order_id=stop_in.order_id,
            customer_id=stop_in.customer_id,
            stop_sequence=(
                stop_in.stop_sequence if stop_in.stop_sequence is not None else default_sequence
            ),
            contact_name=stop_in.contact_name.strip(),
            contact_phone=stop_in.contact_phone,
            address_snapshot=stop_in.address_snapshot.strip(),
            status=StopStatus.PENDING.value,
            crates_dispatched=stop_in.crates_dispatched,
            cod_expected_amount=cod_expected,
        )

    def create_route(
        self,
        payload: DeliveryRouteCreateRequest,
        *,
        actor: AuthenticatedActor | None = None,
    ) -> DeliveryRouteResponse:
        if payload.driver_user_id is not None:
            self._validate_driver_user(payload.driver_user_id)

        seen_order_ids: set[UUID] = set()
        for stop_in in payload.stops:
            if stop_in.order_id is not None:
                if stop_in.order_id in seen_order_ids:
                    raise AppException(
                        message="Duplicate order_id in the same delivery route.",
                        code="DUPLICATE_ROUTE_ORDER",
                        status_code=400,
                    )
                seen_order_ids.add(stop_in.order_id)

        route = DeliveryRoute(
            route_code=self.repo.next_route_code(),
            delivery_date=payload.delivery_date,
            driver_user_id=payload.driver_user_id,
            driver_name=payload.driver_name.strip(),
            driver_phone=payload.driver_phone,
            vehicle_number=payload.vehicle_number,
            status=RouteStatus.PLANNED.value,
            notes=payload.notes,
        )
        for idx, stop_in in enumerate(payload.stops, start=1):
            route.stops.append(self._build_stop(stop_in, idx))
        self.repo.create_route(route)
        self.audit.log_action(
            actor_id=actor.user.id if actor else None,
            target_entity_type="delivery_route",
            target_entity_id=route.id,
            action="logistics.route_created",
            details={"route_code": route.route_code, "stop_count": len(route.stops)},
        )
        self.db.commit()
        refreshed = self.repo.get_route(route.id)
        if refreshed is None:
            raise NotFoundException(message="Delivery route not found after save.")
        return _to_route_response(refreshed)

    def update_route(
        self,
        route_id: UUID,
        payload: DeliveryRouteUpdateRequest,
        actor: AuthenticatedActor,
    ) -> DeliveryRouteResponse:
        route = self.repo.get_route(route_id)
        if route is None:
            raise NotFoundException(message="Delivery route not found.")
        if route.status in {RouteStatus.COMPLETED.value, RouteStatus.CANCELLED.value}:
            raise AppException(
                message="Completed or cancelled routes cannot be edited.",
                code="ROUTE_LOCKED",
                status_code=400,
            )

        if payload.driver_user_id is not None:
            route.driver_user_id = self._validate_driver_user(payload.driver_user_id)
        if payload.delivery_date is not None:
            route.delivery_date = payload.delivery_date
        if payload.driver_name is not None:
            route.driver_name = payload.driver_name.strip()
        if payload.driver_phone is not None:
            route.driver_phone = payload.driver_phone.strip() or None
        if payload.vehicle_number is not None:
            route.vehicle_number = payload.vehicle_number.strip() or None
        if payload.notes is not None:
            route.notes = payload.notes.strip() or None

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="delivery_route",
            target_entity_id=route.id,
            action="logistics.route_updated",
            details={"route_code": route.route_code},
        )
        self.db.commit()
        refreshed = self.repo.get_route(route.id)
        if refreshed is None:
            raise NotFoundException(message="Delivery route not found after save.")
        return _to_route_response(refreshed)

    def add_stop_to_route(
        self,
        route_id: UUID,
        payload: DeliveryStopCreateRequest,
        actor: AuthenticatedActor,
    ) -> DeliveryStopResponse:
        route = self.repo.get_route(route_id)
        if route is None:
            raise NotFoundException(message="Delivery route not found.")
        if route.status in {RouteStatus.COMPLETED.value, RouteStatus.CANCELLED.value}:
            raise AppException(
                message="Cannot add stops to a completed or cancelled route.",
                code="ROUTE_LOCKED",
                status_code=400,
            )
        next_seq = max((s.stop_sequence for s in route.stops), default=0) + 1
        stop = self._build_stop(payload, next_seq)
        stop.route_id = route.id
        route.stops.append(stop)
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="delivery_stop",
            target_entity_id=stop.id,
            action="logistics.stop_added",
            details={"route_id": str(route.id), "contact_name": stop.contact_name},
        )
        self.db.commit()
        self.db.refresh(stop)
        return _to_stop_response(stop)

    def remove_stop_from_route(
        self,
        route_id: UUID,
        stop_id: UUID,
        actor: AuthenticatedActor,
    ) -> None:
        stop = self.repo.get_stop(stop_id)
        if stop is None or stop.route_id != route_id:
            raise NotFoundException(message="Delivery stop not found on this route.")
        if stop.route.status in {RouteStatus.COMPLETED.value, RouteStatus.CANCELLED.value}:
            raise AppException(
                message="Cannot remove stops from a completed or cancelled route.",
                code="ROUTE_LOCKED",
                status_code=400,
            )
        if stop.status == StopStatus.DELIVERED.value:
            raise AppException(
                message="Delivered stops cannot be removed.",
                code="STOP_ALREADY_DELIVERED",
                status_code=400,
            )
        self.repo.delete_stop(stop)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="delivery_stop",
            target_entity_id=stop_id,
            action="logistics.stop_removed",
            details={"route_id": str(route_id)},
        )
        self.db.commit()

    def get_route_load_summary(self, route_id: UUID) -> RouteLoadSummaryResponse:
        route = self.repo.get_route(route_id)
        if route is None:
            raise NotFoundException(message="Delivery route not found.")

        order_ids = list({s.order_id for s in route.stops if s.order_id is not None})
        orders = self.repo.get_orders_with_items(order_ids)
        buckets: dict[tuple[UUID, str], dict] = {}
        for order in orders:
            for item in order.items:
                key = (item.product_id, item.unit)
                if key not in buckets:
                    buckets[key] = {
                        "product_id": item.product_id,
                        "product_code": item.product_code_snapshot,
                        "product_name": item.product_name_snapshot,
                        "hindi_name": item.hindi_name_snapshot,
                        "unit": item.unit,
                        "total_quantity": Decimal("0.000"),
                        "order_ids": set(),
                    }
                buckets[key]["total_quantity"] += item.quantity
                buckets[key]["order_ids"].add(order.id)

        items = [
            RouteLoadItemResponse(
                product_id=entry["product_id"],
                product_code=entry["product_code"],
                product_name=entry["product_name"],
                hindi_name=entry["hindi_name"],
                unit=entry["unit"],
                total_quantity=entry["total_quantity"],
                order_count=len(entry["order_ids"]),
            )
            for entry in sorted(buckets.values(), key=lambda x: x["product_name"])
        ]
        total_crates = sum(s.crates_dispatched for s in route.stops)
        total_cod = sum((s.cod_expected_amount for s in route.stops), Decimal("0.00"))
        return RouteLoadSummaryResponse(
            route_id=route.id,
            route_code=route.route_code,
            total_orders=len(orders),
            total_crates_dispatched=total_crates,
            total_cod_expected=total_cod,
            items=items,
        )

    def update_route_status(
        self, route_id: UUID, payload: RouteStatusUpdateRequest, actor: AuthenticatedActor
    ) -> DeliveryRouteResponse:
        route = self.repo.get_route(route_id)
        if route is None:
            raise NotFoundException(message="Delivery route not found.")

        is_manager = actor.has_permission("logistics.manage")
        if not is_manager and route.driver_user_id != actor.user.id:
            raise ForbiddenException(message="Not allowed to update this route.")
        if payload.status == RouteStatus.CANCELLED.value and not is_manager:
            raise ForbiddenException(message="Only logistics managers can cancel routes.")
        allowed = _ROUTE_TRANSITIONS.get(route.status, set())
        if payload.status != route.status and payload.status not in allowed:
            raise AppException(
                message=f"Cannot transition route from '{route.status}' to '{payload.status}'.",
                code="INVALID_ROUTE_STATUS",
                status_code=400,
            )

        prev_status = route.status
        route.status = payload.status
        now = utc_now()
        if payload.status == RouteStatus.DISPATCHED.value and route.dispatched_at is None:
            route.dispatched_at = now
        if payload.status == RouteStatus.COMPLETED.value:
            route.completed_at = now
        if payload.status == RouteStatus.CANCELLED.value and payload.reason:
            route.cancellation_reason = payload.reason.strip()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="delivery_route",
            target_entity_id=route.id,
            action="logistics.route_status_updated",
            details={
                "new_status": payload.status,
                "reason": payload.reason.strip() if payload.reason else None,
            },
        )

        # Trigger WhatsApp "Out for Delivery" alerts when transitioning to dispatched
        if (
            prev_status != RouteStatus.DISPATCHED.value
            and payload.status == RouteStatus.DISPATCHED.value
        ):
            from app.services.whatsapp_service import WhatsAppService

            wa = WhatsAppService(self.db)
            for stop in route.stops:
                if stop.status == StopStatus.PENDING.value:
                    stop.status = StopStatus.OUT_FOR_DELIVERY.value
                if not stop.contact_phone:
                    continue
                wa.trigger_automation(
                    trigger_key="order_out_for_delivery",
                    phone_number=stop.contact_phone,
                    body=(
                        f"Namaste {stop.contact_name}, your ASL FarmLink delivery "
                        f"({route.route_code}) is out for delivery with {route.driver_name}"
                        + (f" ({route.driver_phone})" if route.driver_phone else "")
                        + (f" in vehicle {route.vehicle_number}" if route.vehicle_number else "")
                        + "."
                    ),
                    language_code="en",
                    related_order_id=stop.order_id,
                )

        self.db.commit()
        refreshed = self.repo.get_route(route.id)
        if refreshed is None:
            raise NotFoundException(message="Delivery route not found after save.")
        return _to_route_response(refreshed)

    def update_stop_status(
        self, stop_id: UUID, payload: StopStatusUpdateRequest, actor: AuthenticatedActor
    ) -> DeliveryStopResponse:
        stop = self.repo.get_stop(stop_id)
        if stop is None:
            raise NotFoundException(message="Delivery stop not found.")

        is_manager = actor.has_permission("logistics.manage")
        if not is_manager and stop.route.driver_user_id != actor.user.id:
            raise ForbiddenException(message="Not allowed to update this delivery stop.")
        if stop.route.status == RouteStatus.CANCELLED.value:
            raise AppException(
                message="Cannot update stops on a cancelled route.",
                code="ROUTE_CANCELLED",
                status_code=400,
            )
        if stop.route.status == RouteStatus.PLANNED.value and payload.status in {
            StopStatus.OUT_FOR_DELIVERY.value,
            StopStatus.DELIVERED.value,
        }:
            raise AppException(
                message="Route must be dispatched before marking stops out for delivery/delivered.",
                code="ROUTE_NOT_DISPATCHED",
                status_code=400,
            )
        allowed = _STOP_TRANSITIONS.get(stop.status, set())
        if payload.status != stop.status and payload.status not in allowed:
            raise AppException(
                message=f"Cannot transition stop from '{stop.status}' to '{payload.status}'.",
                code="INVALID_STOP_STATUS",
                status_code=400,
            )

        if not is_manager:
            if (
                payload.crates_dispatched is not None
                and payload.crates_dispatched != stop.crates_dispatched
            ):
                raise ForbiddenException(
                    message="Only logistics managers can modify crates_dispatched."
                )
            if (
                payload.cod_expected_amount is not None
                and payload.cod_expected_amount != stop.cod_expected_amount
            ):
                raise ForbiddenException(
                    message="Only logistics managers can modify cod_expected_amount."
                )

        stop.status = payload.status
        if payload.recipient_name is not None:
            stop.recipient_name = payload.recipient_name.strip()
        if payload.pod_notes is not None:
            stop.pod_notes = payload.pod_notes.strip()
        if is_manager and payload.crates_dispatched is not None:
            stop.crates_dispatched = payload.crates_dispatched
        if payload.crates_returned is not None:
            stop.crates_returned = payload.crates_returned
        if is_manager and payload.cod_expected_amount is not None:
            stop.cod_expected_amount = payload.cod_expected_amount
        if payload.cod_collected_amount is not None:
            stop.cod_collected_amount = payload.cod_collected_amount
        if payload.status == StopStatus.DELIVERED.value:
            stop.delivered_at = utc_now()
            if stop.order_id is not None:
                order = self.db.get(Order, stop.order_id)
                if order is not None and order.status == OrderStatus.PENDING.value:
                    raise AppException(
                        message="Cannot mark a pending (unconfirmed) order as delivered.",
                        code="ORDER_NOT_CONFIRMED",
                        status_code=400,
                    )
                if order is not None and order.status not in {
                    OrderStatus.CANCELLED.value,
                    OrderStatus.DELIVERED.value,
                }:
                    prev_order_status = order.status
                    order.status = OrderStatus.DELIVERED.value
                    order.status_history.append(
                        OrderStatusHistory(
                            from_status=prev_order_status,
                            to_status=OrderStatus.DELIVERED.value,
                            reason=f"Delivered via route {stop.route.route_code}",
                            changed_by=actor.user.id,
                            created_by=str(actor.user.id),
                        )
                    )

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="delivery_stop",
            target_entity_id=stop.id,
            action="logistics.stop_status_updated",
            details={
                "new_status": payload.status,
                "order_id": str(stop.order_id) if stop.order_id else None,
            },
        )
        self.db.commit()
        self.db.refresh(stop)
        return _to_stop_response(stop)
