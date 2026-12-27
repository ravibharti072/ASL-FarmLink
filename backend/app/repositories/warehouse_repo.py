"""Repository layer for warehouse inventory and stock movements."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.product import Product
from app.models.warehouse import InventoryItem, StockMovement
from app.utils.units import convert_quantity


class WarehouseRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_item(
        self, product_id: UUID, unit: str, *, for_update: bool = False
    ) -> InventoryItem | None:
        stmt = select(InventoryItem).where(
            InventoryItem.product_id == product_id,
            InventoryItem.unit == unit,
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def create_item(self, item: InventoryItem) -> InventoryItem:
        self.db.add(item)
        self.db.flush()
        return item

    def create_movement(self, movement: StockMovement) -> StockMovement:
        self.db.add(movement)
        self.db.flush()
        return movement

    def list_inventory_with_products(self) -> list[tuple[InventoryItem, Product]]:
        stmt = (
            select(InventoryItem, Product)
            .join(Product, Product.id == InventoryItem.product_id)
            .order_by(Product.name.asc())
        )
        return list(self.db.execute(stmt).all())

    def list_movements_with_products(self, limit: int = 100) -> list[tuple[StockMovement, Product]]:
        stmt = (
            select(StockMovement, Product)
            .join(Product, Product.id == StockMovement.product_id)
            .order_by(StockMovement.created_at.desc())
            .limit(limit)
        )
        return list(self.db.execute(stmt).all())

    def get_available_quantities_for_products(
        self, product_ids: list[UUID]
    ) -> dict[UUID, Decimal]:
        """Return available (on_hand - reserved) warehouse stock converted to base_unit."""
        if not product_ids:
            return {}
        stmt = (
            select(InventoryItem, Product)
            .join(Product, Product.id == InventoryItem.product_id)
            .where(InventoryItem.product_id.in_(product_ids))
        )
        totals: dict[UUID, Decimal] = {}
        for item, product in self.db.execute(stmt).all():
            available = max(Decimal("0.000"), item.quantity_on_hand - item.reserved_quantity)
            if available <= Decimal("0.000"):
                continue
            try:
                in_base = convert_quantity(
                    quantity=available,
                    from_unit=item.unit,
                    to_unit=product.base_unit,
                    base_unit=product.base_unit,
                    crate_to_base_factor=product.crate_to_base_factor,
                    bunch_to_base_factor=product.bunch_to_base_factor,
                )
            except AppException:
                continue
            totals[product.id] = totals.get(product.id, Decimal("0.000")) + in_base
        return totals
