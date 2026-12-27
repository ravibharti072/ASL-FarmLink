"""Business logic for warehouse inventory and immutable stock movements."""

from datetime import UTC, datetime
from decimal import Decimal

from fastapi import status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ForbiddenException, NotFoundException
from app.models.product import Product
from app.models.warehouse import InventoryItem, StockMovement, StockMovementType
from app.repositories.warehouse_repo import WarehouseRepository
from app.schemas.warehouse import (
    InventoryItemResponse,
    StockMovementCreateRequest,
    StockMovementResponse,
    WarehouseSummaryResponse,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.utils.datetime import to_business_timezone, utc_now

_ADJUST_TYPES = {
    StockMovementType.ADJUSTMENT_IN.value,
    StockMovementType.ADJUSTMENT_OUT.value,
    StockMovementType.WASTAGE.value,
}

_INBOUND_TYPES = {StockMovementType.INTAKE.value, StockMovementType.ADJUSTMENT_IN.value}
_OUTBOUND_TYPES = {
    StockMovementType.DISPATCH.value,
    StockMovementType.WASTAGE.value,
    StockMovementType.ADJUSTMENT_OUT.value,
    StockMovementType.QC_REJECT.value,
}


class WarehouseService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = WarehouseRepository(db)
        self.audit = AuditService(db)

    def get_summary(self) -> WarehouseSummaryResponse:
        rows = self.repo.list_inventory_with_products()
        total_units = sum((item.quantity_on_hand for item, _ in rows), Decimal("0.000"))
        low_stock = sum(
            1
            for item, _ in rows
            if item.reorder_level > 0 and item.quantity_on_hand <= item.reorder_level
        )
        today_ist = to_business_timezone(utc_now()).date()
        movements = self.repo.list_movements_with_products(limit=2000)
        wastage_today = Decimal("0.000")
        for mov, _ in movements:
            created = mov.created_at
            if created.tzinfo is None:
                created = created.replace(tzinfo=UTC)
            if (
                mov.movement_type == StockMovementType.WASTAGE.value
                and to_business_timezone(created).date() == today_ist
            ):
                wastage_today += mov.quantity

        return WarehouseSummaryResponse(
            total_skus=len(rows),
            total_units_on_hand=total_units,
            low_stock_count=low_stock,
            wastage_today_units=wastage_today,
        )

    def list_inventory(self) -> list[InventoryItemResponse]:
        rows = self.repo.list_inventory_with_products()
        return [
            InventoryItemResponse(
                id=item.id,
                product_id=item.product_id,
                product_name=product.name,
                product_code=product.product_code,
                unit=item.unit,
                quantity_on_hand=item.quantity_on_hand,
                reserved_quantity=item.reserved_quantity,
                available_quantity=item.quantity_on_hand - item.reserved_quantity,
                reorder_level=item.reorder_level,
                quality_grade=item.quality_grade,
                warehouse_location=item.warehouse_location,
                last_received_at=item.last_received_at,
                is_low_stock=item.reorder_level > 0 and item.quantity_on_hand <= item.reorder_level,
            )
            for item, product in rows
        ]

    def list_movements(self) -> list[StockMovementResponse]:
        rows = self.repo.list_movements_with_products(limit=100)
        return [
            StockMovementResponse(
                id=mov.id,
                inventory_item_id=mov.inventory_item_id,
                product_id=mov.product_id,
                product_name=product.name,
                movement_type=mov.movement_type,
                quantity=mov.quantity,
                unit=mov.unit,
                reference_type=mov.reference_type,
                reference_id=mov.reference_id,
                reason=mov.reason,
                created_at=mov.created_at,
            )
            for mov, product in rows
        ]

    def record_movement(
        self, payload: StockMovementCreateRequest, actor: AuthenticatedActor
    ) -> StockMovementResponse:
        if payload.movement_type in _ADJUST_TYPES and not actor.has_permission("inventory.adjust"):
            raise ForbiddenException(
                message="inventory.adjust permission is required for adjustments and wastage."
            )
        if (
            payload.movement_type == StockMovementType.QC_REJECT.value
            and not actor.has_permission("quality.inspect")
        ):
            raise ForbiddenException(
                message="quality.inspect permission is required for QC rejections."
            )

        product = self.db.get(Product, payload.product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")

        unit = payload.unit.strip().lower()
        item = self.repo.get_item(payload.product_id, unit, for_update=True)
        if item is None:
            try:
                with self.db.begin_nested():
                    item = self.repo.create_item(
                        InventoryItem(
                            product_id=payload.product_id,
                            unit=unit,
                            quantity_on_hand=Decimal("0.000"),
                            reserved_quantity=Decimal("0.000"),
                            reorder_level=payload.reorder_level or Decimal("0.000"),
                            quality_grade=payload.quality_grade or "A",
                            warehouse_location=payload.warehouse_location,
                        )
                    )
            except IntegrityError:
                item = self.repo.get_item(payload.product_id, unit, for_update=True)
                if item is None:
                    raise
        else:
            if payload.reorder_level is not None:
                item.reorder_level = payload.reorder_level
            if payload.quality_grade is not None:
                item.quality_grade = payload.quality_grade
            if payload.warehouse_location is not None:
                item.warehouse_location = payload.warehouse_location

        now = utc_now()
        if payload.movement_type in _INBOUND_TYPES:
            item.quantity_on_hand += payload.quantity
            if payload.movement_type == StockMovementType.INTAKE.value:
                item.last_received_at = now
        elif payload.movement_type in _OUTBOUND_TYPES:
            available = item.quantity_on_hand - item.reserved_quantity
            if available < payload.quantity:
                raise AppException(
                    message="Insufficient available stock for this movement.",
                    code="INSUFFICIENT_STOCK",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            item.quantity_on_hand -= payload.quantity

        movement = self.repo.create_movement(
            StockMovement(
                inventory_item_id=item.id,
                product_id=payload.product_id,
                movement_type=payload.movement_type,
                quantity=payload.quantity,
                unit=unit,
                reference_type=payload.reference_type,
                reference_id=payload.reference_id,
                reason=payload.reason,
                performed_by_user_id=actor.user.id,
                created_by=str(actor.user.id),
            )
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="stock_movement",
            target_entity_id=movement.id,
            action=f"warehouse.{payload.movement_type}",
            details={
                "product_id": str(payload.product_id),
                "quantity": str(payload.quantity),
                "unit": unit,
                "reason": payload.reason,
            },
        )
        self.db.commit()
        self.db.refresh(movement)

        return StockMovementResponse(
            id=movement.id,
            inventory_item_id=movement.inventory_item_id,
            product_id=movement.product_id,
            product_name=product.name,
            movement_type=movement.movement_type,
            quantity=movement.quantity,
            unit=movement.unit,
            reference_type=movement.reference_type,
            reference_id=movement.reference_id,
            reason=movement.reason,
            created_at=movement.created_at if isinstance(movement.created_at, datetime) else now,
        )
