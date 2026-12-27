"""Repository layer for delivery routes and stops."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.logistics import DeliveryRoute, DeliveryStop


class LogisticsRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def next_route_code(self) -> str:
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_route_code",
            prefix="RTE",
            model_cls=DeliveryRoute,
            column_name="route_code",
        )

    def create_route(self, route: DeliveryRoute) -> DeliveryRoute:
        self.db.add(route)
        self.db.flush()
        return route

    def get_route(self, route_id: UUID) -> DeliveryRoute | None:
        return self.db.scalar(
            select(DeliveryRoute)
            .options(selectinload(DeliveryRoute.stops))
            .where(DeliveryRoute.id == route_id)
        )

    def get_stop(self, stop_id: UUID) -> DeliveryStop | None:
        return self.db.scalar(
            select(DeliveryStop)
            .options(selectinload(DeliveryStop.route))
            .where(DeliveryStop.id == stop_id)
        )

    def list_routes(self, *, driver_user_id: UUID | None = None) -> list[DeliveryRoute]:
        stmt = (
            select(DeliveryRoute)
            .options(selectinload(DeliveryRoute.stops))
            .order_by(DeliveryRoute.delivery_date.desc(), DeliveryRoute.created_at.desc())
        )
        if driver_user_id is not None:
            stmt = stmt.where(DeliveryRoute.driver_user_id == driver_user_id)
        return list(self.db.scalars(stmt).all())

    def delete_stop(self, stop: DeliveryStop) -> None:
        self.db.delete(stop)
        self.db.flush()

    def list_driver_users(self) -> list:
        from app.models.identity import AccountCategory, AccountStatus, User

        return list(
            self.db.scalars(
                select(User)
                .where(
                    User.account_category == AccountCategory.DRIVER.value,
                    User.status == AccountStatus.ACTIVE.value,
                )
                .order_by(User.full_name.asc())
            ).all()
        )

    def get_orders_with_items(self, order_ids: list[UUID]) -> list:
        from app.models.order import Order, OrderStatus

        if not order_ids:
            return []
        return list(
            self.db.scalars(
                select(Order)
                .options(selectinload(Order.items))
                .where(
                    Order.id.in_(order_ids),
                    Order.deleted_at.is_(None),
                    Order.status != OrderStatus.CANCELLED.value,
                )
            ).all()
        )
