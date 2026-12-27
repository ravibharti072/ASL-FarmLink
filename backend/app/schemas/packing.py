"""Pydantic schemas for unified farm/central-store packing tasks."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.packaging import PackingMode
from app.models.packing import PackingTaskStatus


class PackingTaskItemCreateRequest(BaseModel):
    product_id: UUID
    order_item_id: UUID | None = None
    packaging_material_id: UUID | None = None
    target_quantity: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=3)
    unit: str | None = Field(default=None, max_length=24)
    pack_count: int = Field(default=1, ge=1, le=10000)
    weight_per_pack: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )
    pack_label: str | None = Field(default=None, max_length=120)
    expected_material_qty: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=12, decimal_places=3
    )
    instructions: str | None = Field(default=None, max_length=300)


class PackingTaskCreateRequest(BaseModel):
    packing_location_type: PackingMode | None = None
    farmer_id: UUID | None = None
    order_id: UUID | None = None
    purchase_order_id: UUID | None = None
    assigned_to_user_id: UUID | None = None
    scheduled_date: date | None = None
    packing_notes: str | None = Field(default=None, max_length=1000)
    items: list[PackingTaskItemCreateRequest] = Field(min_length=1, max_length=100)


class PackingTaskItemConfirmation(BaseModel):
    item_id: UUID
    packed_qty_confirmed: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=12, decimal_places=3
    )
    material_used_qty: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=12, decimal_places=3
    )


class PackingTaskTransitionRequest(BaseModel):
    to_status: PackingTaskStatus
    reason: str | None = Field(default=None, max_length=500)
    item_confirmations: list[PackingTaskItemConfirmation] | None = None


class PackingTaskItemResponse(BaseModel):
    id: UUID
    product_id: UUID
    order_item_id: UUID | None
    packaging_material_id: UUID | None
    packaging_material_name: str | None
    packaging_material_type: str | None
    packaging_material_unit: str | None
    product_name_snapshot: str
    hindi_name_snapshot: str
    unit: str
    target_quantity: Decimal
    pack_count: int
    weight_per_pack: Decimal | None
    pack_label: str | None
    expected_material_qty: Decimal
    material_used_qty: Decimal | None
    packed_qty_confirmed: Decimal | None
    instructions: str | None


class PackingTaskResponse(BaseModel):
    id: UUID
    task_code: str
    packing_location_type: str
    farmer_id: UUID | None
    farmer_name: str | None
    farmer_code: str | None
    order_id: UUID | None
    order_number: str | None
    purchase_order_id: UUID | None
    po_number: str | None
    assigned_to_user_id: UUID | None
    scheduled_date: date | None
    status: str
    packing_notes: str | None
    cancellation_reason: str | None
    materials_issued_at: datetime | None
    packed_at: datetime | None
    dispatched_at: datetime | None
    created_at: datetime
    updated_at: datetime
    items: list[PackingTaskItemResponse]


class PackingSummaryResponse(BaseModel):
    default_packing_mode: str
    total_tasks: int
    pending_count: int
    materials_issued_count: int
    packing_count: int
    packed_count: int
    dispatched_count: int
    farm_tasks_count: int
    store_tasks_count: int


class PackingWhatsAppMessageResponse(BaseModel):
    task_code: str
    lang: str
    message: str
