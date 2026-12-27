"""Repository for Customer Orders, Order Items, and Order Status History."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.customer import Customer
from app.models.order import Order, OrderStatus, PaymentStatus


class OrderRepository:
    """SQLAlchemy 2.x repository for customer orders."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def generate_next_order_number(self) -> str:
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_order_number",
            prefix="ORD",
            model_cls=Order,
            column_name="order_number",
        )

    def get_by_id(self, order_id: UUID) -> Order | None:
        return self.db.scalar(
            select(Order)
            .options(
                selectinload(Order.customer),
                selectinload(Order.items),
                selectinload(Order.status_history),
            )
            .where(Order.id == order_id, Order.deleted_at.is_(None))
        )

    def get_by_idempotency_key(self, key: str) -> Order | None:
        return self.db.scalar(
            select(Order)
            .options(
                selectinload(Order.customer),
                selectinload(Order.items),
                selectinload(Order.status_history),
            )
            .where(Order.idempotency_key == key, Order.deleted_at.is_(None))
        )

    def find_recent_duplicate(
        self,
        *,
        customer_id: UUID,
        requested_delivery_date: date,
        since_utc: datetime,
    ) -> list[Order]:
        return list(
            self.db.scalars(
                select(Order)
                .options(selectinload(Order.items))
                .where(
                    Order.customer_id == customer_id,
                    Order.requested_delivery_date == requested_delivery_date,
                    Order.status != OrderStatus.CANCELLED.value,
                    Order.deleted_at.is_(None),
                    Order.created_at >= since_utc,
                )
            ).all()
        )

    def get_customer_unpaid_exposure(
        self, customer_id: UUID, *, exclude_order_id: UUID | None = None
    ) -> Decimal:
        from app.models.finance import Invoice, InvoiceStatus

        stmt = select(Order).where(
            Order.customer_id == customer_id,
            Order.deleted_at.is_(None),
            Order.status != OrderStatus.CANCELLED.value,
            Order.payment_status.in_(
                [PaymentStatus.UNPAID.value, PaymentStatus.PARTIALLY_PAID.value]
            ),
        )
        if exclude_order_id is not None:
            stmt = stmt.where(Order.id != exclude_order_id)
        open_orders = list(self.db.scalars(stmt).all())
        if not open_orders:
            return Decimal("0.00")

        order_ids = [o.id for o in open_orders]
        active_invoices = list(
            self.db.scalars(
                select(Invoice).where(
                    Invoice.order_id.in_(order_ids),
                    Invoice.status != InvoiceStatus.CANCELLED.value,
                )
            ).all()
        )
        invoice_by_order: dict[UUID, Invoice] = {
            inv.order_id: inv for inv in active_invoices if inv.order_id is not None
        }

        exposure = Decimal("0.00")
        for order in open_orders:
            inv = invoice_by_order.get(order.id)
            if inv is not None:
                exposure += max(Decimal("0.00"), inv.total_amount - inv.amount_paid)
            else:
                exposure += order.total_amount
        return exposure

    def list_orders(
        self,
        *,
        scoped_customer_ids: set[UUID] | None = None,
        customer_id: UUID | None = None,
        delivery_date: date | None = None,
        source: str | None = None,
        status: str | None = None,
        search: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[Order], int]:
        stmt = (
            select(Order)
            .join(Customer, Order.customer_id == Customer.id)
            .options(selectinload(Order.customer), selectinload(Order.items))
            .where(Order.deleted_at.is_(None))
        )
        count_stmt = (
            select(func.count(Order.id))
            .join(Customer, Order.customer_id == Customer.id)
            .where(Order.deleted_at.is_(None))
        )

        if scoped_customer_ids is not None:
            if not scoped_customer_ids:
                return [], 0
            stmt = stmt.where(Order.customer_id.in_(scoped_customer_ids))
            count_stmt = count_stmt.where(Order.customer_id.in_(scoped_customer_ids))

        if customer_id is not None:
            stmt = stmt.where(Order.customer_id == customer_id)
            count_stmt = count_stmt.where(Order.customer_id == customer_id)

        if delivery_date is not None:
            stmt = stmt.where(Order.requested_delivery_date == delivery_date)
            count_stmt = count_stmt.where(Order.requested_delivery_date == delivery_date)

        if source:
            stmt = stmt.where(Order.source == source)
            count_stmt = count_stmt.where(Order.source == source)

        if status:
            stmt = stmt.where(Order.status == status)
            count_stmt = count_stmt.where(Order.status == status)

        if search:
            from app.core.security import escape_like

            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                Order.order_number.ilike(pat, escape="\\"),
                Customer.business_name.ilike(pat, escape="\\"),
                Customer.customer_code.ilike(pat, escape="\\"),
                Customer.mobile_number.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(desc(Order.created_at)).offset(offset).limit(limit)
            ).all()
        )
        return items, total

    def list_orders_for_date(self, target_date: date) -> list[Order]:
        return list(
            self.db.scalars(
                select(Order)
                .options(selectinload(Order.items))
                .where(
                    Order.requested_delivery_date == target_date,
                    Order.deleted_at.is_(None),
                )
            ).all()
        )

    def get_dashboard_counts_for_date(self, target_date: date) -> tuple[int, Decimal, int]:
        """Return (non_cancelled_orders_count, sales_inr, pending_orders_count)."""
        orders = self.list_orders_for_date(target_date)
        active_orders = [o for o in orders if o.status != OrderStatus.CANCELLED.value]
        sales = sum((o.total_amount for o in active_orders), Decimal("0.00"))
        pending_total = int(
            self.db.scalar(
                select(func.count(Order.id)).where(
                    Order.deleted_at.is_(None),
                    Order.status == OrderStatus.PENDING.value,
                )
            )
            or 0
        )
        return len(active_orders), sales, pending_total
