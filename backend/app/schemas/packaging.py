"""Pydantic schemas for packaging materials and holder-based movement ledger."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.packaging import (
    HolderType,
    PackagingMaterialType,
    PackagingMovementType,
    PackagingUnit,
)


class PackagingMaterialCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    hindi_name: str = Field(min_length=1, max_length=150)
    material_type: PackagingMaterialType = PackagingMaterialType.RETURNABLE
    unit: PackagingUnit = PackagingUnit.PIECE
    reorder_level: Decimal = Field(
        default=Decimal("0.000"), ge=Decimal("0"), max_digits=12, decimal_places=3
    )
    unit_cost: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    default_capacity_qty: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )
    capacity_unit: str | None = Field(default=None, max_length=24)
    notes: str | None = Field(default=None, max_length=500)


class PackagingMaterialUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    hindi_name: str | None = Field(default=None, min_length=1, max_length=150)
    material_type: PackagingMaterialType | None = None
    unit: PackagingUnit | None = None
    reorder_level: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=12, decimal_places=3
    )
    unit_cost: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    default_capacity_qty: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )
    capacity_unit: str | None = Field(default=None, max_length=24)
    is_active: bool | None = None
    notes: str | None = Field(default=None, max_length=500)


class PackagingMaterialResponse(BaseModel):
    id: UUID
    material_code: str
    name: str
    hindi_name: str
    material_type: str
    unit: str
    stock_on_hand: Decimal
    held_externally_qty: Decimal
    reorder_level: Decimal
    unit_cost: Decimal
    default_capacity_qty: Decimal | None
    capacity_unit: str | None
    is_active: bool
    is_low_stock: bool
    notes: str | None
    created_at: datetime
    updated_at: datetime


class PackagingMovementCreateRequest(BaseModel):
    material_id: UUID
    movement_type: PackagingMovementType
    quantity: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=3)
    holder_type: HolderType | None = None
    holder_id: UUID | None = None
    reference_type: str | None = Field(default=None, max_length=48)
    reference_id: str | None = Field(default=None, max_length=64)
    reason: str | None = Field(default=None, max_length=500)


class PackagingMovementResponse(BaseModel):
    id: UUID
    material_id: UUID
    material_code: str
    material_name: str
    movement_type: str
    quantity: Decimal
    unit: str
    from_holder_type: str
    from_holder_id: UUID | None
    from_holder_label: str
    to_holder_type: str
    to_holder_id: UUID | None
    to_holder_label: str
    reference_type: str | None
    reference_id: str | None
    reason: str | None
    created_at: datetime


class PackagingHolderBalanceResponse(BaseModel):
    material_id: UUID
    material_code: str
    material_name: str
    material_type: str
    unit: str
    holder_type: str
    holder_id: UUID
    holder_name: str
    holder_code: str | None
    quantity_held: Decimal


class PackagingSummaryResponse(BaseModel):
    total_materials: int
    active_materials: int
    low_stock_count: int
    warehouse_total_units: Decimal
    held_by_farmers_units: Decimal
    held_by_customers_units: Decimal
    held_by_drivers_units: Decimal
