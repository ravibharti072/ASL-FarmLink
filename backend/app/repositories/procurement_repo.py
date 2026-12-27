"""Repository for Demand Adjustments, Farmer Availabilities, and Purchase Orders."""

from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.farmer import Farmer, FarmerProduceAvailability, FarmerProduct, FarmerStatus
from app.models.order import Order, OrderStatus
from app.models.procurement import (
    FarmerResponseStatus,
    ProcurementDemandAdjustment,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseOrderStatus,
)
from app.models.product import Product


class ProcurementRepository:
    """SQLAlchemy 2.x repository for demand consolidation and farmer procurement."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def generate_next_po_number(self) -> str:
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_po_number",
            prefix="PO",
            model_cls=PurchaseOrder,
            column_name="po_number",
        )

    def list_confirmed_orders_for_date(self, target_date: date) -> list[Order]:
        confirmed_statuses = [
            OrderStatus.CONFIRMED.value,
            OrderStatus.PROCESSING.value,
            OrderStatus.PACKED.value,
            OrderStatus.DISPATCHED.value,
            OrderStatus.DELIVERED.value,
        ]
        return list(
            self.db.scalars(
                select(Order)
                .options(selectinload(Order.items))
                .where(
                    Order.requested_delivery_date == target_date,
                    Order.deleted_at.is_(None),
                    Order.status.in_(confirmed_statuses),
                )
            ).all()
        )

    def get_adjustments_for_date(
        self, target_date: date
    ) -> dict[UUID, ProcurementDemandAdjustment]:
        rows = list(
            self.db.scalars(
                select(ProcurementDemandAdjustment).where(
                    ProcurementDemandAdjustment.target_date == target_date
                )
            ).all()
        )
        return {r.product_id: r for r in rows}

    def upsert_adjustment(
        self,
        *,
        target_date: date,
        product_id: UUID,
        adjusted_quantity: Decimal,
        reason: str,
        adjusted_by: UUID,
    ) -> ProcurementDemandAdjustment:
        row = self.db.scalar(
            select(ProcurementDemandAdjustment).where(
                ProcurementDemandAdjustment.target_date == target_date,
                ProcurementDemandAdjustment.product_id == product_id,
            )
        )
        if row is None:
            row = ProcurementDemandAdjustment(
                target_date=target_date,
                product_id=product_id,
                adjusted_quantity=adjusted_quantity,
                reason=reason.strip(),
                adjusted_by=adjusted_by,
            )
            self.db.add(row)
        else:
            row.adjusted_quantity = adjusted_quantity
            row.reason = reason.strip()
            row.adjusted_by = adjusted_by
        self.db.flush()
        return row

    def list_po_items_for_demand_date(
        self, target_date: date
    ) -> list[tuple[PurchaseOrderItem, PurchaseOrder]]:
        rows = list(
            self.db.execute(
                select(PurchaseOrderItem, PurchaseOrder)
                .join(PurchaseOrder, PurchaseOrderItem.purchase_order_id == PurchaseOrder.id)
                .where(
                    PurchaseOrder.demand_date == target_date,
                    PurchaseOrder.deleted_at.is_(None),
                    PurchaseOrder.status != PurchaseOrderStatus.CANCELLED.value,
                )
            ).all()
        )
        return [(r[0], r[1]) for r in rows]

    def list_farmer_availabilities_for_product(
        self, product_id: UUID, *, min_date: date | None = None
    ) -> list[tuple[FarmerProduceAvailability, Farmer]]:
        stmt = (
            select(FarmerProduceAvailability, Farmer)
            .join(Farmer, FarmerProduceAvailability.farmer_id == Farmer.id)
            .where(
                FarmerProduceAvailability.product_id == product_id,
                Farmer.deleted_at.is_(None),
                Farmer.status == FarmerStatus.ACTIVE.value,
            )
        )
        if min_date is not None:
            stmt = stmt.where(FarmerProduceAvailability.availability_date >= min_date)
        rows = list(
            self.db.execute(
                stmt.order_by(
                    FarmerProduceAvailability.expected_purchase_price.asc(),
                    desc(FarmerProduceAvailability.available_quantity),
                )
            ).all()
        )
        return [(r[0], r[1]) for r in rows]

    def list_mapped_farmers_for_product(self, product_id: UUID) -> list[Farmer]:
        return list(
            self.db.scalars(
                select(Farmer)
                .join(FarmerProduct, FarmerProduct.farmer_id == Farmer.id)
                .where(
                    FarmerProduct.product_id == product_id,
                    FarmerProduct.is_active.is_(True),
                    Farmer.deleted_at.is_(None),
                    Farmer.status == FarmerStatus.ACTIVE.value,
                )
                .order_by(Farmer.full_name.asc())
            ).all()
        )

    def get_reserved_quantities_by_availability(
        self, availability_ids: list[UUID]
    ) -> dict[UUID, Decimal]:
        if not availability_ids:
            return {}
        from app.utils.units import convert_quantity

        rows = list(
            self.db.execute(
                select(PurchaseOrderItem, PurchaseOrder, FarmerProduceAvailability, Product)
                .join(PurchaseOrder, PurchaseOrderItem.purchase_order_id == PurchaseOrder.id)
                .join(
                    FarmerProduceAvailability,
                    PurchaseOrderItem.availability_id == FarmerProduceAvailability.id,
                )
                .join(Product, PurchaseOrderItem.product_id == Product.id)
                .where(
                    PurchaseOrderItem.availability_id.in_(availability_ids),
                    PurchaseOrder.deleted_at.is_(None),
                    PurchaseOrder.status != PurchaseOrderStatus.CANCELLED.value,
                    PurchaseOrder.farmer_response != FarmerResponseStatus.REJECTED.value,
                )
            ).all()
        )
        reserved: dict[UUID, Decimal] = {}
        for item, _po, av, product in rows:
            if item.availability_id is None:
                continue
            raw_qty = (
                item.confirmed_quantity
                if item.confirmed_quantity is not None
                else item.required_quantity
            )
            qty_in_av_unit = convert_quantity(
                quantity=raw_qty,
                from_unit=item.unit,
                to_unit=av.unit,
                base_unit=product.base_unit,
                crate_to_base_factor=product.crate_to_base_factor,
                bunch_to_base_factor=product.bunch_to_base_factor,
            )
            reserved[item.availability_id] = (
                reserved.get(item.availability_id, Decimal("0.000")) + qty_in_av_unit
            )
        return reserved

    def get_po_by_id(self, po_id: UUID, *, for_update: bool = False) -> PurchaseOrder | None:
        stmt = (
            select(PurchaseOrder)
            .options(
                selectinload(PurchaseOrder.farmer),
                selectinload(PurchaseOrder.items),
                selectinload(PurchaseOrder.status_history),
            )
            .where(PurchaseOrder.id == po_id, PurchaseOrder.deleted_at.is_(None))
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def list_purchase_orders(
        self,
        *,
        farmer_id: UUID | None = None,
        demand_date: date | None = None,
        status: str | None = None,
        farmer_response: str | None = None,
        search: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[PurchaseOrder], int]:
        stmt = (
            select(PurchaseOrder)
            .join(Farmer, PurchaseOrder.farmer_id == Farmer.id)
            .options(selectinload(PurchaseOrder.farmer), selectinload(PurchaseOrder.items))
            .where(PurchaseOrder.deleted_at.is_(None))
        )
        count_stmt = (
            select(func.count(PurchaseOrder.id))
            .join(Farmer, PurchaseOrder.farmer_id == Farmer.id)
            .where(PurchaseOrder.deleted_at.is_(None))
        )

        if farmer_id is not None:
            stmt = stmt.where(PurchaseOrder.farmer_id == farmer_id)
            count_stmt = count_stmt.where(PurchaseOrder.farmer_id == farmer_id)
        if demand_date is not None:
            stmt = stmt.where(PurchaseOrder.demand_date == demand_date)
            count_stmt = count_stmt.where(PurchaseOrder.demand_date == demand_date)
        if status:
            stmt = stmt.where(PurchaseOrder.status == status)
            count_stmt = count_stmt.where(PurchaseOrder.status == status)
        if farmer_response:
            stmt = stmt.where(PurchaseOrder.farmer_response == farmer_response)
            count_stmt = count_stmt.where(PurchaseOrder.farmer_response == farmer_response)
        if search:
            from app.core.security import escape_like

            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                PurchaseOrder.po_number.ilike(pat, escape="\\"),
                Farmer.full_name.ilike(pat, escape="\\"),
                Farmer.farmer_code.ilike(pat, escape="\\"),
                Farmer.mobile_number.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(desc(PurchaseOrder.created_at)).offset(offset).limit(limit)
            ).all()
        )
        return items, total

    def get_dashboard_procurement_stats(self, target_date: date) -> tuple[Decimal, int]:
        """Return (procurement_cost_inr_for_date, awaiting_confirmation_po_count)."""
        pos = list(
            self.db.scalars(
                select(PurchaseOrder).where(
                    PurchaseOrder.demand_date == target_date,
                    PurchaseOrder.deleted_at.is_(None),
                    PurchaseOrder.status != PurchaseOrderStatus.CANCELLED.value,
                )
            ).all()
        )
        cost = sum((p.total_amount for p in pos), Decimal("0.00"))
        awaiting = int(
            self.db.scalar(
                select(func.count(PurchaseOrder.id)).where(
                    PurchaseOrder.deleted_at.is_(None),
                    PurchaseOrder.status == PurchaseOrderStatus.AWAITING_CONFIRMATION.value,
                )
            )
            or 0
        )
        return cost, awaiting
