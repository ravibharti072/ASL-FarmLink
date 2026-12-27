"""Business logic for Demand Consolidation and Farmer Procurement (MVP)."""

import math
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ForbiddenException, NotFoundException
from app.core.security import utc_now
from app.models.farmer import FarmerStatus
from app.models.procurement import (
    FarmerResponseStatus,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseOrderStatus,
    PurchaseOrderStatusHistory,
)
from app.models.product import ProductPrice, ProductStatus
from app.repositories.farmer_repo import FarmerRepository
from app.repositories.pricing_repo import PricingRepository
from app.repositories.procurement_repo import ProcurementRepository
from app.repositories.product_repo import ProductRepository
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.procurement import (
    DemandAdjustmentUpsertRequest,
    DemandConsolidationResponse,
    DemandConsolidationRowResponse,
    FarmerCandidateResponse,
    FarmerResponseRecordRequest,
    PurchaseOrderCreateRequest,
    PurchaseOrderDetailResponse,
    PurchaseOrderItemResponse,
    PurchaseOrderStatusHistoryResponse,
    PurchaseOrderSummaryResponse,
    PurchaseOrderTransitionRequest,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.services.pricing_service import PricingService
from app.services.system_service import NotificationService
from app.utils.units import convert_quantity

TWO_PLACES = Decimal("0.01")

PO_TRANSITIONS: dict[str, set[str]] = {
    PurchaseOrderStatus.DRAFT.value: {
        PurchaseOrderStatus.AWAITING_CONFIRMATION.value,
        PurchaseOrderStatus.CONFIRMED.value,
        PurchaseOrderStatus.CANCELLED.value,
    },
    PurchaseOrderStatus.AWAITING_CONFIRMATION.value: {
        PurchaseOrderStatus.CONFIRMED.value,
        PurchaseOrderStatus.PARTIALLY_CONFIRMED.value,
        PurchaseOrderStatus.CANCELLED.value,
    },
    PurchaseOrderStatus.CONFIRMED.value: {
        PurchaseOrderStatus.READY_FOR_COLLECTION.value,
        PurchaseOrderStatus.CANCELLED.value,
    },
    PurchaseOrderStatus.PARTIALLY_CONFIRMED.value: {
        PurchaseOrderStatus.READY_FOR_COLLECTION.value,
        PurchaseOrderStatus.CANCELLED.value,
    },
    PurchaseOrderStatus.READY_FOR_COLLECTION.value: {
        PurchaseOrderStatus.RECEIVED.value,
        PurchaseOrderStatus.CANCELLED.value,
    },
    PurchaseOrderStatus.RECEIVED.value: set(),
    PurchaseOrderStatus.CANCELLED.value: set(),
}

CONFIRMED_PO_STATUSES = {
    PurchaseOrderStatus.CONFIRMED.value,
    PurchaseOrderStatus.PARTIALLY_CONFIRMED.value,
    PurchaseOrderStatus.READY_FOR_COLLECTION.value,
    PurchaseOrderStatus.RECEIVED.value,
}

PENDING_PO_STATUSES = {
    PurchaseOrderStatus.DRAFT.value,
    PurchaseOrderStatus.AWAITING_CONFIRMATION.value,
}


def _q2(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class ProcurementService:
    """Service layer for daily demand consolidation, farmer selection, and purchase orders."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = ProcurementRepository(db)
        self.farmer_repo = FarmerRepository(db)
        self.product_repo = ProductRepository(db)
        self.pricing_repo = PricingRepository(db)
        self.notifications = NotificationService(db)
        self.audit = AuditService(db)

    def _current_approved_price(self, product_id: UUID) -> ProductPrice | None:
        from app.utils.pricing import resolve_current_approved_price

        product = self.product_repo.get_by_id(product_id)
        if product is None:
            return None
        return resolve_current_approved_price(product.prices)

    def get_daily_demand(self, target_date: date) -> DemandConsolidationResponse:
        orders = self.repo.list_confirmed_orders_for_date(target_date)
        adjustments = self.repo.get_adjustments_for_date(target_date)
        po_items = self.repo.list_po_items_for_demand_date(target_date)

        product_map: dict[UUID, dict] = {}

        def _ensure_entry(product_id: UUID) -> dict | None:
            if product_id in product_map:
                return product_map[product_id]
            prod = self.product_repo.get_by_id(product_id)
            if prod is None:
                return None
            cur_price = self._current_approved_price(product_id)
            product_map[product_id] = {
                "product_id": prod.id,
                "product_code": prod.product_code,
                "product_name": prod.name,
                "hindi_name": prod.hindi_name,
                "unit": prod.base_unit,
                "customer_demand": Decimal("0.000"),
                "confirmed_order_ids": set(),
                "confirmed_procurement_qty": Decimal("0.000"),
                "pending_procurement_qty": Decimal("0.000"),
                "reference_purchase_price": (
                    cur_price.farmer_purchase_price if cur_price is not None else None
                ),
            }
            return product_map[product_id]

        for order in orders:
            for item in order.items:
                entry = _ensure_entry(item.product_id)
                if entry is None:
                    continue
                entry["customer_demand"] += item.quantity
                entry["confirmed_order_ids"].add(order.id)

        for prod_id in adjustments:
            _ensure_entry(prod_id)

        for po_item, po in po_items:
            entry = _ensure_entry(po_item.product_id)
            if entry is None:
                continue
            qty = (
                po_item.confirmed_quantity
                if po_item.confirmed_quantity is not None
                else po_item.required_quantity
            )
            if po.status in CONFIRMED_PO_STATUSES:
                entry["confirmed_procurement_qty"] += qty
            elif po.status in PENDING_PO_STATUSES:
                entry["pending_procurement_qty"] += po_item.required_quantity

        from app.repositories.warehouse_repo import WarehouseRepository

        available_by_product = WarehouseRepository(self.db).get_available_quantities_for_products(
            list(product_map.keys())
        )

        rows: list[DemandConsolidationRowResponse] = []
        total_shortage_items = 0
        total_est_cost = Decimal("0.00")

        for prod_id, entry in sorted(product_map.items(), key=lambda x: x[1]["product_name"]):
            adj = adjustments.get(prod_id)
            customer_demand: Decimal = entry["customer_demand"]
            effective_demand = adj.adjusted_quantity if adj is not None else customer_demand
            available_inv = available_by_product.get(prod_id, Decimal("0.000"))
            confirmed_qty: Decimal = entry["confirmed_procurement_qty"]
            pending_qty: Decimal = entry["pending_procurement_qty"]
            shortage = max(
                Decimal("0.000"),
                effective_demand - available_inv - confirmed_qty - pending_qty,
            )
            ref_price: Decimal | None = entry["reference_purchase_price"]
            est_cost = _q2(shortage * ref_price) if ref_price is not None else Decimal("0.00")
            if shortage > Decimal("0.000"):
                total_shortage_items += 1
            total_est_cost = _q2(total_est_cost + est_cost)

            rows.append(
                DemandConsolidationRowResponse(
                    product_id=prod_id,
                    product_code=entry["product_code"],
                    product_name=entry["product_name"],
                    hindi_name=entry["hindi_name"],
                    unit=entry["unit"],
                    customer_demand=customer_demand,
                    adjusted_demand=adj.adjusted_quantity if adj is not None else None,
                    adjustment_reason=adj.reason if adj is not None else None,
                    effective_demand=effective_demand,
                    available_inventory=available_inv,
                    confirmed_procurement_qty=confirmed_qty,
                    pending_procurement_qty=pending_qty,
                    remaining_shortage=shortage,
                    reference_purchase_price=ref_price,
                    estimated_procurement_cost=est_cost,
                    confirmed_order_count=len(entry["confirmed_order_ids"]),
                )
            )

        return DemandConsolidationResponse(
            target_date=target_date,
            total_products=len(rows),
            total_shortage_items=total_shortage_items,
            total_estimated_cost=total_est_cost,
            items=rows,
        )

    def upsert_demand_adjustment(
        self,
        payload: DemandAdjustmentUpsertRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> DemandConsolidationResponse:
        product = self.product_repo.get_by_id(payload.product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        row = self.repo.upsert_adjustment(
            target_date=payload.target_date,
            product_id=product.id,
            adjusted_quantity=payload.adjusted_quantity,
            reason=payload.reason,
            adjusted_by=actor.user.id,
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="procurement_demand_adjustment",
            target_entity_id=row.id,
            action="procurement.demand_adjusted",
            ip_address=ip_address,
            details={
                "target_date": str(payload.target_date),
                "product_id": str(product.id),
                "adjusted_quantity": str(payload.adjusted_quantity),
                "reason": payload.reason,
            },
        )
        return self.get_daily_demand(payload.target_date)

    def get_farmer_candidates(self, product_id: UUID) -> list[FarmerCandidateResponse]:
        product = self.product_repo.get_by_id(product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")

        from app.utils.datetime import to_business_timezone

        today_ist = to_business_timezone(utc_now()).date()
        avail_rows = self.repo.list_farmer_availabilities_for_product(
            product_id, min_date=today_ist
        )
        avail_ids = [av.id for av, _f in avail_rows]
        reserved_map = self.repo.get_reserved_quantities_by_availability(avail_ids)
        mapped_farmers = self.repo.list_mapped_farmers_for_product(product_id)
        mapped_farmer_ids = {f.id for f in mapped_farmers}
        farmers_with_avail_ids = {farmer.id for _av, farmer in avail_rows}

        candidates: list[FarmerCandidateResponse] = []
        for av, farmer in avail_rows:
            reserved = reserved_map.get(av.id, Decimal("0.000"))
            remaining = max(Decimal("0.000"), av.available_quantity - reserved)
            candidates.append(
                FarmerCandidateResponse(
                    availability_id=av.id,
                    farmer_id=farmer.id,
                    farmer_code=farmer.farmer_code,
                    farmer_name=farmer.full_name,
                    village=farmer.village,
                    district=farmer.district,
                    pickup_address=farmer.pickup_address,
                    preferred_communication=farmer.preferred_communication,
                    preferred_language=farmer.preferred_language,
                    available_quantity=av.available_quantity,
                    reserved_quantity=reserved,
                    remaining_available=remaining,
                    unit=av.unit,
                    expected_purchase_price=av.expected_purchase_price,
                    availability_date=av.availability_date,
                    is_suggested=remaining > Decimal("0.000"),
                    has_availability=True,
                    is_mapped_supplier=farmer.id in mapped_farmer_ids,
                )
            )

        cur_price = self._current_approved_price(product_id)
        fallback_price = (
            cur_price.farmer_purchase_price if cur_price is not None else Decimal("0.00")
        )
        for farmer in mapped_farmers:
            if farmer.id in farmers_with_avail_ids:
                continue
            candidates.append(
                FarmerCandidateResponse(
                    availability_id=None,
                    farmer_id=farmer.id,
                    farmer_code=farmer.farmer_code,
                    farmer_name=farmer.full_name,
                    village=farmer.village,
                    district=farmer.district,
                    pickup_address=farmer.pickup_address,
                    preferred_communication=farmer.preferred_communication,
                    preferred_language=farmer.preferred_language,
                    available_quantity=Decimal("0.000"),
                    reserved_quantity=Decimal("0.000"),
                    remaining_available=Decimal("0.000"),
                    unit=product.base_unit,
                    expected_purchase_price=fallback_price,
                    availability_date=None,
                    is_suggested=False,
                    has_availability=False,
                    is_mapped_supplier=True,
                )
            )
        return candidates

    def create_purchase_order(
        self,
        payload: PurchaseOrderCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> PurchaseOrder:
        farmer = self.farmer_repo.get_by_id(payload.farmer_id)
        if farmer is None or farmer.status != FarmerStatus.ACTIVE.value:
            raise AppException(
                message="Selected farmer is unavailable or inactive.",
                code="FARMER_UNAVAILABLE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        demand = self.get_daily_demand(payload.demand_date)
        shortage_by_product = {r.product_id: r.remaining_shortage for r in demand.items}

        avail_ids = sorted(
            {i.availability_id for i in payload.items if i.availability_id is not None},
            key=str,
        )
        if avail_ids:
            from sqlalchemy import select

            from app.models.farmer import FarmerProduceAvailability

            # Lock availability rows in deterministic order to prevent double-booking & deadlocks.
            self.db.scalars(
                select(FarmerProduceAvailability)
                .where(FarmerProduceAvailability.id.in_(avail_ids))
                .order_by(FarmerProduceAvailability.id.asc())
                .with_for_update()
            ).all()
        reserved_map = self.repo.get_reserved_quantities_by_availability(avail_ids)

        po_items: list[PurchaseOrderItem] = []
        total_amount = Decimal("0.00")
        margin_warnings: list[str] = []
        excess_detected = False
        seen_product_ids: set[UUID] = set()
        seen_avail_ids: set[UUID] = set()

        for line in payload.items:
            if line.product_id in seen_product_ids:
                raise AppException(
                    message="Duplicate product entries are not allowed in a single purchase order.",
                    code="DUPLICATE_PO_ITEM",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            seen_product_ids.add(line.product_id)
            if line.availability_id is not None:
                if line.availability_id in seen_avail_ids:
                    raise AppException(
                        message="Duplicate availability record in a single purchase order.",
                        code="DUPLICATE_PO_AVAILABILITY",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                seen_avail_ids.add(line.availability_id)

            product = self.product_repo.get_by_id(line.product_id)
            if product is None or product.status != ProductStatus.ACTIVE.value:
                raise AppException(
                    message="Selected product is unavailable or inactive.",
                    code="PRODUCT_UNAVAILABLE",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

            if line.availability_id is not None:
                av = next(
                    (a for a in farmer.produce_availabilities if a.id == line.availability_id),
                    None,
                )
                if av is None or av.product_id != product.id:
                    raise AppException(
                        message="Availability record does not match the selected farmer/product.",
                        code="INVALID_AVAILABILITY",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                reserved = reserved_map.get(av.id, Decimal("0.000"))
                raw_remaining_av = max(Decimal("0.000"), av.available_quantity - reserved)
                remaining_av_in_base = convert_quantity(
                    quantity=raw_remaining_av,
                    from_unit=av.unit,
                    to_unit=product.base_unit,
                    base_unit=product.base_unit,
                    crate_to_base_factor=product.crate_to_base_factor,
                    bunch_to_base_factor=product.bunch_to_base_factor,
                )
                if line.required_quantity > remaining_av_in_base:
                    raise AppException(
                        message=(
                            f"Requested {line.required_quantity} {product.base_unit} of "
                            f"{product.name} exceeds farmer's remaining availability "
                            f"({remaining_av_in_base} {product.base_unit})."
                        ),
                        code="INSUFFICIENT_FARMER_AVAILABILITY",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                reserved_map[av.id] = reserved + convert_quantity(
                    quantity=line.required_quantity,
                    from_unit=product.base_unit,
                    to_unit=av.unit,
                    base_unit=product.base_unit,
                    crate_to_base_factor=product.crate_to_base_factor,
                    bunch_to_base_factor=product.bunch_to_base_factor,
                )

            remaining_shortage = shortage_by_product.get(product.id, Decimal("0.000"))
            if not payload.is_manual_stock and line.required_quantity > remaining_shortage:
                excess_detected = True
            shortage_by_product[product.id] = max(
                Decimal("0.000"), remaining_shortage - line.required_quantity
            )

            cur_price = self._current_approved_price(product.id)
            if cur_price is not None:
                rule = self.pricing_repo.get_rule_by_product(product.id)
                op_cost = rule.estimated_operating_cost_per_unit if rule else Decimal("0.00")
                wastage = rule.estimated_wastage_percent if rule else Decimal("0.00")
                min_margin = rule.min_margin_percent if rule else Decimal("10.00")
                metrics = PricingService.calculate_metrics(
                    purchase_price=line.agreed_purchase_price,
                    selling_price=cur_price.customer_selling_price,
                    operating_cost_per_unit=op_cost,
                    wastage_percent=wastage,
                    min_margin_percent=min_margin,
                )
                if metrics.is_negative_margin or metrics.is_below_min_margin:
                    margin_warnings.append(
                        f"{product.name}: margin drops to {metrics.contribution_margin_percent}% "
                        f"(min {min_margin}%)"
                    )

            line_total = _q2(line.required_quantity * line.agreed_purchase_price)
            total_amount = _q2(total_amount + line_total)
            po_items.append(
                PurchaseOrderItem(
                    product_id=product.id,
                    availability_id=line.availability_id,
                    product_code_snapshot=product.product_code,
                    product_name_snapshot=product.name,
                    hindi_name_snapshot=product.hindi_name,
                    unit=product.base_unit,
                    required_quantity=line.required_quantity,
                    confirmed_quantity=None,
                    agreed_purchase_price=line.agreed_purchase_price,
                    line_total=line_total,
                )
            )

        if excess_detected and not (
            payload.excess_purchase_reason and payload.excess_purchase_reason.strip()
        ):
            raise AppException(
                message=(
                    "Procurement exceeds remaining customer demand. "
                    "Provide an excess_purchase_reason or mark as manual stock."
                ),
                code="EXCESS_PURCHASE_REASON_REQUIRED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        initial_status = (
            PurchaseOrderStatus.AWAITING_CONFIRMATION.value
            if payload.send_for_confirmation
            else PurchaseOrderStatus.DRAFT.value
        )
        po = PurchaseOrder(
            po_number=self.repo.generate_next_po_number(),
            farmer_id=farmer.id,
            demand_date=payload.demand_date,
            status=initial_status,
            farmer_response=FarmerResponseStatus.AWAITING_RESPONSE.value,
            expected_collection_date=payload.expected_collection_date,
            expected_collection_time=(
                payload.expected_collection_time.strip()
                if payload.expected_collection_time
                else None
            ),
            pickup_address=(payload.pickup_address or farmer.pickup_address).strip(),
            total_amount=total_amount,
            is_manual_stock=payload.is_manual_stock,
            excess_purchase_reason=(
                payload.excess_purchase_reason.strip() if payload.excess_purchase_reason else None
            ),
            margin_warning="; ".join(margin_warnings) if margin_warnings else None,
            notes=payload.notes.strip() if payload.notes else None,
            created_by=actor.user.id,
            items=po_items,
            status_history=[
                PurchaseOrderStatusHistory(
                    from_status=None,
                    to_status=initial_status,
                    reason="Purchase order created",
                    changed_by=actor.user.id,
                    created_by=str(actor.user.id),
                )
            ],
        )
        self.db.add(po)
        self.db.flush()

        if initial_status == PurchaseOrderStatus.AWAITING_CONFIRMATION.value:
            self.notifications.create_notification(
                user_id=None,
                title=f"PO {po.po_number} Awaiting Farmer Confirmation",
                message=f"Purchase order for {farmer.full_name} (₹{po.total_amount}) sent.",
                category="procurement",
                link_href=f"/admin/procurement/purchase-orders/{po.id}",
            )

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="purchase_order",
            target_entity_id=po.id,
            action="purchase_order.created",
            ip_address=ip_address,
            details={
                "po_number": po.po_number,
                "farmer_id": str(farmer.id),
                "total_amount": str(po.total_amount),
                "margin_warning": po.margin_warning,
            },
        )
        loaded_po = self.repo.get_po_by_id(po.id) or po
        if initial_status == PurchaseOrderStatus.AWAITING_CONFIRMATION.value:
            from app.services.whatsapp_service import WhatsAppService

            detail = self.to_detail_response(loaded_po)
            msg_body = (
                detail.whatsapp_message_hi
                if farmer.preferred_language == "hi"
                else detail.whatsapp_message_en
            )
            WhatsAppService(self.db).trigger_automation(
                trigger_key="po_created",
                phone_number=farmer.mobile_number,
                body=msg_body,
                language_code=farmer.preferred_language,
                related_po_id=loaded_po.id,
            )
        return loaded_po

    def record_farmer_response(
        self,
        po_id: UUID,
        payload: FarmerResponseRecordRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> PurchaseOrder:
        po = self.repo.get_po_by_id(po_id)
        if po is None:
            raise NotFoundException(message="Purchase order not found.")
        if po.status not in {
            PurchaseOrderStatus.DRAFT.value,
            PurchaseOrderStatus.AWAITING_CONFIRMATION.value,
            PurchaseOrderStatus.PARTIALLY_CONFIRMED.value,
        }:
            raise AppException(
                message="Farmer response can only be recorded for open purchase orders.",
                code="INVALID_PO_STATUS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        prev_status = po.status
        valid_item_ids = {item.id for item in po.items}
        conf_map = {c.item_id: c.confirmed_quantity for c in payload.item_confirmations}
        unknown_ids = set(conf_map.keys()) - valid_item_ids
        if unknown_ids:
            raise AppException(
                message="One or more item_confirmations do not belong to this purchase order.",
                code="INVALID_PO_ITEM_ID",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if payload.response == FarmerResponseStatus.ACCEPTED.value:
            if prev_status == PurchaseOrderStatus.PARTIALLY_CONFIRMED.value:
                raise AppException(
                    message=(
                        "Cannot revert a partially confirmed purchase order to full acceptance "
                        "without creating a new PO or confirming remaining quantities."
                    ),
                    code="INVALID_PO_STATUS",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            for item in po.items:
                item.confirmed_quantity = item.required_quantity
                item.line_total = _q2(item.required_quantity * item.agreed_purchase_price)
            po.farmer_response = FarmerResponseStatus.ACCEPTED.value
            po.status = PurchaseOrderStatus.CONFIRMED.value
        elif payload.response == FarmerResponseStatus.PARTIALLY_ACCEPTED.value:
            if not conf_map:
                raise AppException(
                    message="Provide confirmed_quantity for items on partial acceptance.",
                    code="ITEM_CONFIRMATIONS_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if len(conf_map) != len(payload.item_confirmations):
                raise AppException(
                    message="Duplicate item_id entries are not allowed in item_confirmations.",
                    code="DUPLICATE_PO_ITEM_CONFIRMATION",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            missing_ids = valid_item_ids - set(conf_map.keys())
            if missing_ids:
                raise AppException(
                    message=(
                        "Provide an explicit confirmed_quantity for every purchase order item "
                        "on partial acceptance (do not omit unconfirmed items)."
                    ),
                    code="INCOMPLETE_ITEM_CONFIRMATIONS",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            total_confirmed_qty = Decimal("0.000")
            for item in po.items:
                c_qty = conf_map[item.id]
                if c_qty < Decimal("0") or c_qty > item.required_quantity:
                    raise AppException(
                        message=(
                            f"Confirmed quantity for {item.product_name_snapshot} must be "
                            f"between 0 and {item.required_quantity}."
                        ),
                        code="INVALID_CONFIRMED_QUANTITY",
                        status_code=status.HTTP_400_BAD_REQUEST,
                    )
                item.confirmed_quantity = c_qty
                item.line_total = _q2(c_qty * item.agreed_purchase_price)
                total_confirmed_qty += c_qty
            if total_confirmed_qty == Decimal("0.000"):
                po.farmer_response = FarmerResponseStatus.REJECTED.value
                po.status = PurchaseOrderStatus.CANCELLED.value
                po.cancellation_reason = (
                    payload.notes.strip() if payload.notes else "Zero quantity confirmed by farmer"
                )
            else:
                po.farmer_response = FarmerResponseStatus.PARTIALLY_ACCEPTED.value
                po.status = PurchaseOrderStatus.PARTIALLY_CONFIRMED.value
        else:
            for item in po.items:
                item.confirmed_quantity = Decimal("0.000")
                item.line_total = Decimal("0.00")
            po.farmer_response = FarmerResponseStatus.REJECTED.value
            po.status = PurchaseOrderStatus.CANCELLED.value
            po.cancellation_reason = (
                payload.notes.strip() if payload.notes else "Rejected by farmer"
            )

        po.total_amount = _q2(sum((i.line_total for i in po.items), Decimal("0.00")))
        po.response_notes = payload.notes.strip() if payload.notes else None
        po.responded_at = utc_now()
        po.status_history.append(
            PurchaseOrderStatusHistory(
                from_status=prev_status,
                to_status=po.status,
                reason=f"Farmer response: {payload.response}"
                + (f" ({payload.notes.strip()})" if payload.notes else ""),
                changed_by=actor.user.id,
                created_by=str(actor.user.id),
            )
        )
        self.db.flush()

        if payload.response in {
            FarmerResponseStatus.PARTIALLY_ACCEPTED.value,
            FarmerResponseStatus.REJECTED.value,
        }:
            self.notifications.create_notification(
                user_id=None,
                title=f"PO {po.po_number} {payload.response.replace('_', ' ').title()}",
                message=f"{po.farmer.full_name} responded {payload.response}; check shortages.",
                category="procurement",
                link_href=f"/admin/procurement/purchase-orders/{po.id}",
            )

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="purchase_order",
            target_entity_id=po.id,
            action=f"purchase_order.farmer_{payload.response}",
            ip_address=ip_address,
            details={"po_number": po.po_number, "new_status": po.status},
        )
        return self.repo.get_po_by_id(po.id) or po

    def transition_po_status(
        self,
        po_id: UUID,
        payload: PurchaseOrderTransitionRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> PurchaseOrder:
        po = self.repo.get_po_by_id(po_id, for_update=True)
        if po is None:
            raise NotFoundException(message="Purchase order not found.")
        allowed = PO_TRANSITIONS.get(po.status, set())
        if payload.to_status not in allowed:
            raise AppException(
                message=f"Cannot transition PO from '{po.status}' to '{payload.to_status}'.",
                code="INVALID_PO_TRANSITION",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if payload.to_status == PurchaseOrderStatus.CANCELLED.value:
            if not (payload.reason and payload.reason.strip()):
                raise AppException(
                    message="Cancellation reason is required.",
                    code="CANCELLATION_REASON_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            po.cancellation_reason = payload.reason.strip()

        if payload.to_status == PurchaseOrderStatus.CONFIRMED.value and (
            po.status == PurchaseOrderStatus.DRAFT.value or bool(po.margin_warning)
        ):
            if not actor.has_permission("procurement.approve"):
                raise ForbiddenException(
                    message=(
                        "procurement.approve permission is required to confirm a draft PO "
                        "directly or approve a PO with a margin warning."
                    )
                )

        prev_status = po.status
        po.status = payload.to_status
        po.status_history.append(
            PurchaseOrderStatusHistory(
                from_status=prev_status,
                to_status=payload.to_status,
                reason=payload.reason.strip() if payload.reason else None,
                changed_by=actor.user.id,
                created_by=str(actor.user.id),
            )
        )
        self.db.flush()

        ledger_credited = False
        if payload.to_status == PurchaseOrderStatus.RECEIVED.value:
            credit_amount = _q2(po.total_amount)
            if credit_amount > Decimal("0.00"):
                from sqlalchemy import select

                from app.models.finance import FarmerLedgerEntry, LedgerEntryType
                from app.repositories.finance_repo import FinanceRepository

                existing_credit = self.db.scalar(
                    select(FarmerLedgerEntry.id).where(
                        FarmerLedgerEntry.entry_type == LedgerEntryType.CREDIT_PURCHASE.value,
                        FarmerLedgerEntry.reference_type == "purchase_order",
                        FarmerLedgerEntry.reference_id == str(po.id),
                    )
                )
                if existing_credit is None:
                    FinanceRepository(self.db).create_ledger_entry(
                        FarmerLedgerEntry(
                            farmer_id=po.farmer_id,
                            entry_type=LedgerEntryType.CREDIT_PURCHASE.value,
                            amount=credit_amount,
                            reference_type="purchase_order",
                            reference_id=str(po.id),
                            description=f"Purchase order {po.po_number} received",
                            created_by=str(actor.user.id),
                        )
                    )
                    ledger_credited = True

        audit_details: dict[str, object] = {
            "po_number": po.po_number,
            "to_status": payload.to_status,
        }
        if ledger_credited:
            audit_details["ledger_credited_amount"] = str(_q2(po.total_amount))

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="purchase_order",
            target_entity_id=po.id,
            action=f"purchase_order.{payload.to_status}",
            ip_address=ip_address,
            details=audit_details,
        )
        if payload.to_status == PurchaseOrderStatus.CANCELLED.value:
            from app.services.whatsapp_service import WhatsAppService

            WhatsAppService(self.db).trigger_automation(
                trigger_key="po_updated_or_cancelled",
                phone_number=po.farmer.mobile_number,
                body=f"PO {po.po_number} has been cancelled. Reason: {po.cancellation_reason}",
                language_code=po.farmer.preferred_language,
                related_po_id=po.id,
            )
        return self.repo.get_po_by_id(po.id) or po

    def list_purchase_orders(
        self,
        *,
        farmer_id: UUID | None = None,
        demand_date: date | None = None,
        status_filter: str | None = None,
        farmer_response: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[PurchaseOrderSummaryResponse]:
        offset = (page - 1) * page_size
        pos, total = self.repo.list_purchase_orders(
            farmer_id=farmer_id,
            demand_date=demand_date,
            status=status_filter,
            farmer_response=farmer_response,
            search=search,
            offset=offset,
            limit=page_size,
        )
        items = [
            PurchaseOrderSummaryResponse(
                id=p.id,
                po_number=p.po_number,
                farmer_id=p.farmer_id,
                farmer_code=p.farmer.farmer_code,
                farmer_name=p.farmer.full_name,
                farmer_mobile=p.farmer.mobile_number,
                demand_date=p.demand_date,
                expected_collection_date=p.expected_collection_date,
                status=p.status,
                farmer_response=p.farmer_response,
                total_amount=p.total_amount,
                item_count=len(p.items),
                is_manual_stock=p.is_manual_stock,
                margin_warning=p.margin_warning,
                created_at=p.created_at,
            )
            for p in pos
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

    def get_po_detail(self, po_id: UUID) -> PurchaseOrderDetailResponse:
        po = self.repo.get_po_by_id(po_id)
        if po is None:
            raise NotFoundException(message="Purchase order not found.")
        return self.to_detail_response(po)

    @staticmethod
    def to_detail_response(po: PurchaseOrder) -> PurchaseOrderDetailResponse:
        lines_en = "\n".join(
            f"- {i.product_name_snapshot}: {i.required_quantity} {i.unit}"
            f" @ ₹{i.agreed_purchase_price}/{i.unit}"
            for i in po.items
        )
        lines_hi = "\n".join(
            f"- {i.hindi_name_snapshot} ({i.product_name_snapshot}): "
            f"{i.required_quantity} {i.unit} @ ₹{i.agreed_purchase_price}/{i.unit}"
            for i in po.items
        )
        msg_en = (
            f"Namaste {po.farmer.full_name},\n"
            f"ASL FarmLink Purchase Order {po.po_number} for {po.expected_collection_date}:\n"
            f"{lines_en}\n"
            f"Total: ₹{po.total_amount}. Pickup: {po.pickup_address}.\n"
            f"Please reply YES / PARTIAL / NO."
        )
        msg_hi = (
            f"नमस्ते {po.farmer.full_name} जी,\n"
            f"ASL FarmLink खरीद ऑर्डर {po.po_number} (संग्रह तिथि: {po.expected_collection_date}):\n"
            f"{lines_hi}\n"
            f"कुल राशि: ₹{po.total_amount}। पिकअप पता: {po.pickup_address}।\n"
            f"कृपया हाँ / आंशिक / नहीं में उत्तर दें।"
        )
        return PurchaseOrderDetailResponse(
            id=po.id,
            po_number=po.po_number,
            farmer_id=po.farmer_id,
            farmer_code=po.farmer.farmer_code,
            farmer_name=po.farmer.full_name,
            farmer_mobile=po.farmer.mobile_number,
            preferred_communication=po.farmer.preferred_communication,
            preferred_language=po.farmer.preferred_language,
            demand_date=po.demand_date,
            expected_collection_date=po.expected_collection_date,
            expected_collection_time=po.expected_collection_time,
            pickup_address=po.pickup_address,
            status=po.status,
            farmer_response=po.farmer_response,
            response_notes=po.response_notes,
            responded_at=po.responded_at,
            total_amount=po.total_amount,
            is_manual_stock=po.is_manual_stock,
            excess_purchase_reason=po.excess_purchase_reason,
            margin_warning=po.margin_warning,
            notes=po.notes,
            cancellation_reason=po.cancellation_reason,
            whatsapp_message_en=msg_en,
            whatsapp_message_hi=msg_hi,
            items=[
                PurchaseOrderItemResponse(
                    id=i.id,
                    product_id=i.product_id,
                    availability_id=i.availability_id,
                    product_code=i.product_code_snapshot,
                    product_name=i.product_name_snapshot,
                    hindi_name=i.hindi_name_snapshot,
                    unit=i.unit,
                    required_quantity=i.required_quantity,
                    confirmed_quantity=i.confirmed_quantity,
                    agreed_purchase_price=i.agreed_purchase_price,
                    line_total=i.line_total,
                )
                for i in po.items
            ],
            status_history=[
                PurchaseOrderStatusHistoryResponse(
                    id=h.id,
                    from_status=h.from_status,
                    to_status=h.to_status,
                    reason=h.reason,
                    changed_by=h.changed_by,
                    created_at=h.created_at,
                )
                for h in sorted(po.status_history, key=lambda x: x.created_at)
            ],
            created_at=po.created_at,
            updated_at=po.updated_at,
        )
