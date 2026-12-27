"""Pydantic schemas for warehouse inventory and stock movements."""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

MovementTypeLiteral = Literal[
    "intake",
    "dispatch",
    "wastage",
    "adjustment_in",
    "adjustment_out",
    "qc_reject",
]


class WarehouseSummaryResponse(BaseModel):
    total_skus: int
    total_units_on_hand: Decimal
    low_stock_count: int
    wastage_today_units: Decimal


class InventoryItemResponse(BaseModel):
    id: UUID
    product_id: UUID
    product_name: str
    product_code: str
    unit: str
    quantity_on_hand: Decimal
    reserved_quantity: Decimal
    available_quantity: Decimal
    reorder_level: Decimal
    quality_grade: str
    warehouse_location: str | None
    last_received_at: datetime | None
    is_low_stock: bool


class StockMovementCreateRequest(BaseModel):
    product_id: UUID
    unit: Literal["kg", "gram", "quintal", "ton", "piece", "dozen", "crate", "bunch"]
    movement_type: MovementTypeLiteral
    quantity: Decimal = Field(..., gt=Decimal("0"), max_digits=12, decimal_places=3)
    reorder_level: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=12, decimal_places=3
    )
    quality_grade: Literal["A", "B", "C"] | None = None
    warehouse_location: str | None = Field(default=None, max_length=120)
    reference_type: str | None = Field(default="manual", max_length=48)
    reference_id: str | None = Field(default=None, max_length=64)
    reason: str | None = Field(default=None, max_length=500)


class StockMovementResponse(BaseModel):
    id: UUID
    inventory_item_id: UUID
    product_id: UUID
    product_name: str
    movement_type: str
    quantity: Decimal
    unit: str
    reference_type: str | None
    reference_id: str | None
    reason: str | None
    created_at: datetime
