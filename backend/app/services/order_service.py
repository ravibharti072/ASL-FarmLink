"""Business logic for Customer Portal and Order Management (MVP)."""

import math
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import (
    AppException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from app.models.customer import Customer, CustomerStatus, PaymentTerms
from app.models.identity import AccountCategory
from app.models.order import Order, OrderItem, OrderSource, OrderStatus, OrderStatusHistory
from app.models.product import ProductPrice, ProductStatus
from app.repositories.customer_repo import CustomerRepository
from app.repositories.order_repo import OrderRepository
from app.repositories.product_repo import ProductRepository
from app.repositories.system_repo import CompanySettingsRepository
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.order import (
    CustomerPortalProfileResponse,
    CustomerPortalProfileUpdateRequest,
    DailyOrderSummaryResponse,
    OrderCreateRequest,
    OrderDetailResponse,
    OrderItemInput,
    OrderItemResponse,
    OrderStatusHistoryResponse,
    OrderStatusTransitionRequest,
    OrderSummaryItemResponse,
    OrderUpdatePendingRequest,
    ProductDemandSummaryItem,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.system_service import NotificationService
from app.utils.datetime import to_business_timezone, utc_now

TWO_PLACES = Decimal("0.01")

ORDER_TRANSITIONS: dict[str, set[str]] = {
    OrderStatus.PENDING.value: {OrderStatus.CONFIRMED.value, OrderStatus.CANCELLED.value},
    OrderStatus.CONFIRMED.value: {OrderStatus.PROCESSING.value, OrderStatus.CANCELLED.value},
    OrderStatus.PROCESSING.value: {OrderStatus.PACKED.value, OrderStatus.CANCELLED.value},
    OrderStatus.PACKED.value: {OrderStatus.DISPATCHED.value, OrderStatus.CANCELLED.value},
    OrderStatus.DISPATCHED.value: {OrderStatus.DELIVERED.value},
    OrderStatus.DELIVERED.value: set(),
    OrderStatus.CANCELLED.value: set(),
}


def _q2(val: Decimal) -> Decimal:
    return val.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class OrderService:
    """Service layer enforcing ordering rules, published pricing, and lifecycle transitions."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = OrderRepository(db)
        self.customer_repo = CustomerRepository(db)
        self.product_repo = ProductRepository(db)
        self.settings_repo = CompanySettingsRepository(db)
        self.notifications = NotificationService(db)
        self.audit = AuditService(db)

    def _is_customer_actor(self, actor: AuthenticatedActor) -> bool:
        return actor.user.account_category == AccountCategory.CUSTOMER.value

    def _get_customer_for_portal_actor(self, actor: AuthenticatedActor) -> Customer:
        customer = self.db.scalar(
            select(Customer).where(
                Customer.linked_user_id == actor.user.id,
                Customer.deleted_at.is_(None),
            )
        )
        if customer is None:
            scoped = AuthorizationPolicyService.get_scoped_customer_ids(actor)
            if scoped:
                customer = self.customer_repo.get_by_id(next(iter(scoped)))
        if customer is None:
            raise ForbiddenException(
                message="Your account is not linked to an active commercial customer profile."
            )
        return customer

    def _assert_order_access(self, order: Order, actor: AuthenticatedActor) -> None:
        if self._is_customer_actor(actor):
            own_customer = self._get_customer_for_portal_actor(actor)
            if order.customer_id != own_customer.id:
                raise ForbiddenException(message="You may only access your own orders.")
            return
        if not AuthorizationPolicyService.has_company_scope(actor):
            AuthorizationPolicyService.assert_can_access_customer(actor, str(order.customer_id))

    def _get_published_selling_price(self, product_id: UUID) -> tuple[Decimal, str, str, str, str]:
        product = self.product_repo.get_by_id(product_id)
        if product is None or product.status != ProductStatus.ACTIVE.value:
            raise AppException(
                message="Selected product is unavailable or inactive.",
                code="PRODUCT_UNAVAILABLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        from app.utils.pricing import resolve_current_approved_price

        current_price: ProductPrice | None = resolve_current_approved_price(product.prices)
        if current_price is None:
            raise AppException(
                message=(
                    f"Product '{product.name}' does not have an approved published selling price."
                ),
                code="NO_PUBLISHED_PRICE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        return (
            current_price.customer_selling_price,
            product.product_code,
            product.name,
            product.hindi_name,
            product.base_unit,
        )

    def _build_items_and_subtotal(
        self, inputs: list[OrderItemInput]
    ) -> tuple[list[OrderItem], Decimal]:
        seen: set[UUID] = set()
        items: list[OrderItem] = []
        subtotal = Decimal("0.00")
        for line in inputs:
            if line.product_id in seen:
                raise AppException(
                    message="Duplicate product entries are not allowed in a single order.",
                    code="DUPLICATE_ORDER_PRODUCT",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            seen.add(line.product_id)
            unit_price, code, name, hindi_name, unit = self._get_published_selling_price(
                line.product_id
            )
            line_total = _q2(line.quantity * unit_price)
            subtotal = _q2(subtotal + line_total)
            items.append(
                OrderItem(
                    product_id=line.product_id,
                    product_code_snapshot=code,
                    product_name_snapshot=name,
                    hindi_name_snapshot=hindi_name,
                    unit=unit,
                    quantity=line.quantity,
                    unit_selling_price=unit_price,
                    line_total=line_total,
                )
            )
        return items, subtotal

    def _validate_delivery_cutoff(
        self,
        *,
        requested_delivery_date: date,
        cutoff_overridden: bool,
        cutoff_override_reason: str | None,
        is_customer_actor: bool,
    ) -> tuple[bool, str | None]:
        settings = self.settings_repo.get_or_create_default()
        now_ist = to_business_timezone(utc_now(), settings.timezone)
        today_ist = now_ist.date()

        if requested_delivery_date < today_ist:
            raise AppException(
                message="Requested delivery date cannot be in the past.",
                code="PAST_DELIVERY_DATE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if requested_delivery_date == today_ist:
            current_hhmm = now_ist.strftime("%H:%M")
            if current_hhmm >= settings.order_cutoff_time:
                if is_customer_actor or not cutoff_overridden:
                    raise AppException(
                        message=(
                            f"Daily same-day order cutoff ({settings.order_cutoff_time} IST) "
                            "has passed. Please select a next-day advance delivery date."
                        ),
                        code="ORDER_CUTOFF_PASSED",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                if not (cutoff_override_reason and cutoff_override_reason.strip()):
                    raise AppException(
                        message="A reason is required to override the daily order cutoff.",
                        code="CUTOFF_OVERRIDE_REASON_REQUIRED",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                return True, cutoff_override_reason.strip()
        return False, None

    def _validate_credit_and_minimum(
        self,
        *,
        customer: Customer,
        subtotal: Decimal,
        total_amount: Decimal,
        exclude_order_id: UUID | None = None,
    ) -> None:
        settings = self.settings_repo.get_or_create_default()
        if subtotal < settings.minimum_order_value:
            raise AppException(
                message=f"Minimum order subtotal is ₹{settings.minimum_order_value}.",
                code="BELOW_MINIMUM_ORDER_VALUE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if (
            customer.payment_terms == PaymentTerms.CREDIT.value
            and customer.credit_limit is not None
        ):
            # Lock the customer row so concurrent orders cannot both pass the credit limit check.
            locked_customer = self.db.scalar(
                select(Customer).where(Customer.id == customer.id).with_for_update()
            )
            effective_limit = (
                locked_customer.credit_limit
                if locked_customer is not None and locked_customer.credit_limit is not None
                else customer.credit_limit
            )
            exposure = self.repo.get_customer_unpaid_exposure(
                customer.id, exclude_order_id=exclude_order_id
            )
            if exposure + total_amount > effective_limit:
                raise AppException(
                    message=(
                        f"Order exceeds customer credit limit of ₹{effective_limit} "
                        f"(current unpaid exposure: ₹{exposure})."
                    ),
                    code="CREDIT_LIMIT_EXCEEDED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

    def create_order(
        self,
        payload: OrderCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Order:
        is_customer = self._is_customer_actor(actor)
        if is_customer:
            customer = self._get_customer_for_portal_actor(actor)
            if payload.customer_id is not None and payload.customer_id != customer.id:
                raise ForbiddenException(message="Customers can only place orders for themselves.")
            source = OrderSource.WEB_PORTAL.value
            discount = Decimal("0.00")
            delivery_charges = Decimal("0.00")
            if payload.discount_amount > Decimal("0") or payload.cutoff_overridden:
                raise ForbiddenException(
                    message="Customers cannot apply manual discounts or override cutoff rules."
                )
        else:
            if payload.customer_id is None:
                raise AppException(
                    message="customer_id is required when staff creates an order.",
                    code="CUSTOMER_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if not AuthorizationPolicyService.has_company_scope(actor):
                AuthorizationPolicyService.assert_can_access_customer(
                    actor, str(payload.customer_id)
                )
            customer = self.customer_repo.get_by_id(payload.customer_id)
            if customer is None:
                raise NotFoundException(message="Customer not found.")
            source = payload.source
            if payload.discount_amount > Decimal("0") and not actor.has_permission("orders.update"):
                raise ForbiddenException(
                    message="orders.update permission is required to apply manual discounts."
                )
            if payload.cutoff_overridden and not actor.has_permission("orders.update"):
                raise ForbiddenException(
                    message="orders.update permission is required to override order cutoff rules."
                )
            discount = _q2(payload.discount_amount)
            delivery_charges = _q2(payload.delivery_charges)

        raw_idem_key = (
            payload.idempotency_key.strip() if payload.idempotency_key else None
        ) or None
        clean_idem_key: str | None = None
        if raw_idem_key:
            import hashlib

            clean_idem_key = hashlib.sha256(
                f"{customer.id}:{raw_idem_key}".encode()
            ).hexdigest()
            existing = self.repo.get_by_idempotency_key(clean_idem_key)
            if existing is not None:
                self._assert_order_access(existing, actor)
                return existing

        if customer.status != CustomerStatus.ACTIVE.value:
            raise AppException(
                message="Inactive customers cannot place orders.",
                code="CUSTOMER_INACTIVE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        overridden, override_reason = self._validate_delivery_cutoff(
            requested_delivery_date=payload.requested_delivery_date,
            cutoff_overridden=payload.cutoff_overridden,
            cutoff_override_reason=payload.cutoff_override_reason,
            is_customer_actor=is_customer,
        )

        items, subtotal = self._build_items_and_subtotal(payload.items)
        if discount > subtotal:
            raise AppException(
                message="Discount cannot exceed order subtotal.",
                code="INVALID_DISCOUNT",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        total_amount = _q2(subtotal - discount + delivery_charges)

        self._validate_credit_and_minimum(
            customer=customer, subtotal=subtotal, total_amount=total_amount
        )

        # Duplicate order guard within 60 seconds when no idempotency key is provided
        if not clean_idem_key:
            recent = self.repo.find_recent_duplicate(
                customer_id=customer.id,
                requested_delivery_date=payload.requested_delivery_date,
                since_utc=utc_now() - timedelta(seconds=60),
            )
            requested_sig = sorted(
                (str(i.product_id), str(i.quantity.quantize(Decimal("0.001")))) for i in items
            )
            for prev in recent:
                prev_sig = sorted(
                    (str(i.product_id), str(i.quantity.quantize(Decimal("0.001"))))
                    for i in prev.items
                )
                if prev_sig == requested_sig:
                    raise ConflictException(
                        message=(
                            f"Duplicate order detected (matches {prev.order_number}). "
                            "Wait a moment or modify the existing order."
                        )
                    )

        address = (payload.delivery_address or customer.delivery_address).strip()
        if len(address) < 3:
            raise AppException(
                message="Delivery address is required.",
                code="DELIVERY_ADDRESS_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        order = Order(
            order_number=self.repo.generate_next_order_number(),
            customer_id=customer.id,
            source=source,
            status=OrderStatus.PENDING.value,
            subtotal_amount=subtotal,
            discount_amount=discount,
            delivery_charges=delivery_charges,
            total_amount=total_amount,
            requested_delivery_date=payload.requested_delivery_date,
            requested_delivery_time=(
                payload.requested_delivery_time.strip()
                if payload.requested_delivery_time
                else customer.preferred_delivery_time
            ),
            delivery_address=address,
            payment_method=payload.payment_method or customer.preferred_payment_method,
            customer_notes=payload.customer_notes.strip() if payload.customer_notes else None,
            cutoff_overridden=overridden,
            cutoff_override_reason=override_reason,
            idempotency_key=clean_idem_key,
            created_by=actor.user.id,
            items=items,
            status_history=[
                OrderStatusHistory(
                    from_status=None,
                    to_status=OrderStatus.PENDING.value,
                    reason="Order created",
                    changed_by=actor.user.id,
                    created_by=str(actor.user.id),
                )
            ],
        )
        self.db.add(order)
        self.db.flush()

        self.notifications.create_notification(
            user_id=None,
            title=f"New Order {order.order_number}",
            message=f"{customer.business_name} placed order for ₹{order.total_amount}.",
            category="order",
            link_href=f"/admin/orders/{order.id}",
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="order",
            target_entity_id=order.id,
            action="order.created",
            ip_address=ip_address,
            details={
                "order_number": order.order_number,
                "customer_id": str(customer.id),
                "source": source,
                "total_amount": str(order.total_amount),
            },
        )
        return self.repo.get_by_id(order.id) or order

    def update_pending_order(
        self,
        order_id: UUID,
        payload: OrderUpdatePendingRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Order:
        order = self.repo.get_by_id(order_id)
        if order is None:
            raise NotFoundException(message="Order not found.")
        self._assert_order_access(order, actor)

        if order.status != OrderStatus.PENDING.value:
            raise AppException(
                message="Only pending orders can be modified.",
                code="ORDER_NOT_EDITABLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if payload.requested_delivery_date is not None:
            same_date = payload.requested_delivery_date == order.requested_delivery_date
            self._validate_delivery_cutoff(
                requested_delivery_date=payload.requested_delivery_date,
                cutoff_overridden=order.cutoff_overridden if same_date else False,
                cutoff_override_reason=order.cutoff_override_reason if same_date else None,
                is_customer_actor=self._is_customer_actor(actor),
            )
            order.requested_delivery_date = payload.requested_delivery_date

        if payload.requested_delivery_time is not None:
            order.requested_delivery_time = payload.requested_delivery_time.strip() or None
        if payload.delivery_address is not None:
            cleaned_addr = payload.delivery_address.strip()
            if len(cleaned_addr) < 3:
                raise AppException(
                    message="Delivery address must be at least 3 characters.",
                    code="DELIVERY_ADDRESS_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            order.delivery_address = cleaned_addr
        if payload.payment_method is not None:
            order.payment_method = payload.payment_method
        if payload.customer_notes is not None:
            order.customer_notes = payload.customer_notes.strip() or None
        is_customer = self._is_customer_actor(actor)
        if not is_customer and payload.discount_amount is not None:
            order.discount_amount = _q2(payload.discount_amount)
        if not is_customer and payload.delivery_charges is not None:
            order.delivery_charges = _q2(payload.delivery_charges)

        if payload.items is not None:
            new_items, new_subtotal = self._build_items_and_subtotal(payload.items)
            order.items.clear()
            self.db.flush()
            for item in new_items:
                order.items.append(item)
            order.subtotal_amount = new_subtotal

        if order.discount_amount > order.subtotal_amount:
            raise AppException(
                message="Discount cannot exceed order subtotal.",
                code="INVALID_DISCOUNT",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        order.total_amount = _q2(
            order.subtotal_amount - order.discount_amount + order.delivery_charges
        )

        self._validate_credit_and_minimum(
            customer=order.customer,
            subtotal=order.subtotal_amount,
            total_amount=order.total_amount,
            exclude_order_id=order.id,
        )
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="order",
            target_entity_id=order.id,
            action="order.updated",
            ip_address=ip_address,
            details={"order_number": order.order_number, "total_amount": str(order.total_amount)},
        )
        return self.repo.get_by_id(order.id) or order

    def transition_status(
        self,
        order_id: UUID,
        payload: OrderStatusTransitionRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Order:
        order = self.repo.get_by_id(order_id)
        if order is None:
            raise NotFoundException(message="Order not found.")
        self._assert_order_access(order, actor)

        allowed_targets = ORDER_TRANSITIONS.get(order.status, set())
        if payload.to_status not in allowed_targets:
            raise AppException(
                message=f"Cannot transition order from '{order.status}' to '{payload.to_status}'.",
                code="INVALID_STATUS_TRANSITION",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if payload.to_status == OrderStatus.CANCELLED.value:
            if not actor.has_permission("orders.cancel"):
                raise ForbiddenException(message="orders.cancel permission is required.")
            if not (payload.reason and payload.reason.strip()):
                raise AppException(
                    message="Cancellation reason is required.",
                    code="CANCELLATION_REASON_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            order.cancellation_reason = payload.reason.strip()
        elif not actor.has_permission("orders.update"):
            raise ForbiddenException(message="orders.update permission is required.")

        prev_status = order.status
        order.status = payload.to_status
        if payload.to_status == OrderStatus.CONFIRMED.value:
            order.confirmed_by = actor.user.id
            order.confirmed_at = utc_now()

        order.status_history.append(
            OrderStatusHistory(
                from_status=prev_status,
                to_status=payload.to_status,
                reason=payload.reason.strip() if payload.reason else None,
                changed_by=actor.user.id,
                created_by=str(actor.user.id),
            )
        )
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="order",
            target_entity_id=order.id,
            action=f"order.{payload.to_status}",
            ip_address=ip_address,
            details={
                "order_number": order.order_number,
                "from_status": prev_status,
                "to_status": payload.to_status,
            },
        )
        from app.services.whatsapp_service import WhatsAppService

        wa = WhatsAppService(self.db)
        if payload.to_status == OrderStatus.CONFIRMED.value:
            wa.trigger_automation(
                trigger_key="order_confirmed",
                phone_number=order.customer.mobile_number,
                body=(
                    f"Order {order.order_number} confirmed for {order.requested_delivery_date}."
                    f" Total: ₹{order.total_amount}."
                ),
                related_order_id=order.id,
            )
        elif payload.to_status == OrderStatus.CANCELLED.value:
            wa.trigger_automation(
                trigger_key="order_cancelled",
                phone_number=order.customer.mobile_number,
                body=(
                    f"Order {order.order_number} has been cancelled. "
                    f"Reason: {order.cancellation_reason}"
                ),
                related_order_id=order.id,
            )
        elif payload.to_status in {
            OrderStatus.PROCESSING.value,
            OrderStatus.PACKED.value,
            OrderStatus.DISPATCHED.value,
            OrderStatus.DELIVERED.value,
        }:
            wa.trigger_automation(
                trigger_key="order_status_updated",
                phone_number=order.customer.mobile_number,
                body=f"Order {order.order_number} status updated to {payload.to_status}.",
                related_order_id=order.id,
            )
        return self.repo.get_by_id(order.id) or order

    def list_orders(
        self,
        actor: AuthenticatedActor,
        *,
        customer_id: UUID | None = None,
        delivery_date: date | None = None,
        source: str | None = None,
        status_filter: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[OrderSummaryItemResponse]:
        scoped_ids: set[UUID] | None = None
        if self._is_customer_actor(actor):
            own = self._get_customer_for_portal_actor(actor)
            scoped_ids = {own.id}
        elif not AuthorizationPolicyService.has_company_scope(actor):
            scoped_ids = AuthorizationPolicyService.get_scoped_customer_ids(actor)

        offset = (page - 1) * page_size
        orders, total = self.repo.list_orders(
            scoped_customer_ids=scoped_ids,
            customer_id=customer_id,
            delivery_date=delivery_date,
            source=source,
            status=status_filter,
            search=search,
            offset=offset,
            limit=page_size,
        )
        items = [
            OrderSummaryItemResponse(
                id=o.id,
                order_number=o.order_number,
                customer_id=o.customer_id,
                customer_code=o.customer.customer_code,
                customer_name=o.customer.business_name,
                source=o.source,
                status=o.status,
                payment_status=o.payment_status,
                subtotal_amount=o.subtotal_amount,
                discount_amount=o.discount_amount,
                delivery_charges=o.delivery_charges,
                total_amount=o.total_amount,
                requested_delivery_date=o.requested_delivery_date,
                requested_delivery_time=o.requested_delivery_time,
                item_count=len(o.items),
                created_at=o.created_at,
            )
            for o in orders
        ]
        return PaginatedResponse(
            data=items,
            meta=PaginatedMeta(
                page=page,
                page_size=page_size,
                total_items=total,
                total_pages=max(1, math.ceil(total / page_size)) if total else 1,
            ),
        )

    def get_order_detail(self, order_id: UUID, actor: AuthenticatedActor) -> OrderDetailResponse:
        order = self.repo.get_by_id(order_id)
        if order is None:
            raise NotFoundException(message="Order not found.")
        self._assert_order_access(order, actor)
        return self.to_detail_response(order)

    @staticmethod
    def to_detail_response(order: Order) -> OrderDetailResponse:
        return OrderDetailResponse(
            id=order.id,
            order_number=order.order_number,
            customer_id=order.customer_id,
            customer_code=order.customer.customer_code,
            customer_name=order.customer.business_name,
            customer_mobile=order.customer.mobile_number,
            source=order.source,
            status=order.status,
            payment_status=order.payment_status,
            subtotal_amount=order.subtotal_amount,
            discount_amount=order.discount_amount,
            delivery_charges=order.delivery_charges,
            total_amount=order.total_amount,
            requested_delivery_date=order.requested_delivery_date,
            requested_delivery_time=order.requested_delivery_time,
            delivery_address=order.delivery_address,
            payment_method=order.payment_method,
            customer_notes=order.customer_notes,
            cancellation_reason=order.cancellation_reason,
            cutoff_overridden=order.cutoff_overridden,
            cutoff_override_reason=order.cutoff_override_reason,
            items=[
                OrderItemResponse(
                    id=i.id,
                    product_id=i.product_id,
                    product_code=i.product_code_snapshot,
                    product_name=i.product_name_snapshot,
                    hindi_name=i.hindi_name_snapshot,
                    unit=i.unit,
                    quantity=i.quantity,
                    unit_selling_price=i.unit_selling_price,
                    line_total=i.line_total,
                )
                for i in order.items
            ],
            status_history=[
                OrderStatusHistoryResponse(
                    id=h.id,
                    from_status=h.from_status,
                    to_status=h.to_status,
                    reason=h.reason,
                    changed_by=h.changed_by,
                    created_at=h.created_at,
                )
                for h in sorted(order.status_history, key=lambda x: x.created_at)
            ],
            confirmed_at=order.confirmed_at,
            created_at=order.created_at,
            updated_at=order.updated_at,
        )

    def get_daily_summary(self, target_date: date) -> DailyOrderSummaryResponse:
        orders = self.repo.list_orders_for_date(target_date)
        active = [o for o in orders if o.status != OrderStatus.CANCELLED.value]
        pending_count = sum(1 for o in active if o.status == OrderStatus.PENDING.value)
        confirmed_count = sum(1 for o in active if o.status != OrderStatus.PENDING.value)
        total_sales = _q2(sum((o.total_amount for o in active), Decimal("0.00")))

        agg: dict[UUID, dict] = {}
        for o in active:
            for item in o.items:
                entry = agg.get(item.product_id)
                if entry is None:
                    agg[item.product_id] = {
                        "product_id": item.product_id,
                        "product_code": item.product_code_snapshot,
                        "product_name": item.product_name_snapshot,
                        "hindi_name": item.hindi_name_snapshot,
                        "unit": item.unit,
                        "total_quantity": item.quantity,
                        "order_ids": {o.id},
                        "total_sales_amount": item.line_total,
                    }
                else:
                    entry["total_quantity"] += item.quantity
                    entry["order_ids"].add(o.id)
                    entry["total_sales_amount"] = _q2(
                        entry["total_sales_amount"] + item.line_total
                    )

        product_totals = [
            ProductDemandSummaryItem(
                product_id=v["product_id"],
                product_code=v["product_code"],
                product_name=v["product_name"],
                hindi_name=v["hindi_name"],
                unit=v["unit"],
                total_quantity=v["total_quantity"],
                order_count=len(v["order_ids"]),
                total_sales_amount=v["total_sales_amount"],
            )
            for v in sorted(agg.values(), key=lambda x: x["product_name"])
        ]

        return DailyOrderSummaryResponse(
            target_date=target_date,
            total_orders=len(active),
            pending_orders=pending_count,
            confirmed_orders=confirmed_count,
            total_sales_amount=total_sales,
            product_totals=product_totals,
        )

    def get_customer_portal_profile(
        self, actor: AuthenticatedActor
    ) -> CustomerPortalProfileResponse:
        c = self._get_customer_for_portal_actor(actor)
        return CustomerPortalProfileResponse(
            customer_id=c.id,
            customer_code=c.customer_code,
            business_name=c.business_name,
            contact_person_name=c.contact_person_name,
            mobile_number=c.mobile_number,
            email=c.email,
            customer_type=c.customer_type,
            delivery_address=c.delivery_address,
            preferred_delivery_time=c.preferred_delivery_time,
            delivery_instructions=c.delivery_instructions,
            preferred_payment_method=c.preferred_payment_method,
            payment_terms=c.payment_terms,
            credit_limit=c.credit_limit,
            status=c.status,
        )

    def update_customer_portal_profile(
        self,
        payload: CustomerPortalProfileUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> CustomerPortalProfileResponse:
        c = self._get_customer_for_portal_actor(actor)
        if payload.delivery_address is not None:
            c.delivery_address = payload.delivery_address.strip()
        if payload.preferred_delivery_time is not None:
            c.preferred_delivery_time = payload.preferred_delivery_time.strip() or None
        if payload.delivery_instructions is not None:
            c.delivery_instructions = payload.delivery_instructions.strip() or None
        if payload.preferred_payment_method is not None:
            c.preferred_payment_method = payload.preferred_payment_method
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer",
            target_entity_id=c.id,
            action="customer_portal.profile_updated",
            ip_address=ip_address,
        )
        return self.get_customer_portal_profile(actor)
