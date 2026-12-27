"""Pydantic schemas for Demand Consolidation and Farmer Procurement (MVP)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

PurchaseOrderStatusLiteral = Literal[
    "draft",
    "awaiting_confirmation",
    "confirmed",
    "partially_confirmed",
    "ready_for_collection",
    "received",
    "cancelled",
]

FarmerResponseLiteral = Literal[
    "awaiting_response",
    "accepted",
    "partially_accepted",
    "rejected",
]


class DemandConsolidationRowResponse(BaseModel):
    product_id: UUID
    product_code: str
    product_name: str
    hindi_name: str
    unit: str
    customer_demand: Decimal
    adjusted_demand: Decimal | None = None
    adjustment_reason: str | None = None
    effective_demand: Decimal
    available_inventory: Decimal = Decimal("0.000")
    confirmed_procurement_qty: Decimal
    pending_procurement_qty: Decimal
    remaining_shortage: Decimal
    reference_purchase_price: Decimal | None = None
    estimated_procurement_cost: Decimal
    confirmed_order_count: int


class DemandConsolidationResponse(BaseModel):
    target_date: date
    total_products: int
    total_shortage_items: int
    total_estimated_cost: Decimal
    items: list[DemandConsolidationRowResponse]


class DemandAdjustmentUpsertRequest(BaseModel):
    target_date: date
    product_id: UUID
    adjusted_quantity: Decimal = Field(ge=Decimal("0"), max_digits=12, decimal_places=3)
    reason: str = Field(min_length=3, max_length=500)


class FarmerCandidateResponse(BaseModel):
    availability_id: UUID | None = None
    farmer_id: UUID
    farmer_code: str
    farmer_name: str
    village: str
    district: str
    pickup_address: str
    preferred_communication: str
    preferred_language: str
    available_quantity: Decimal
    reserved_quantity: Decimal
    remaining_available: Decimal
    unit: str
    expected_purchase_price: Decimal
    availability_date: date | None = None
    is_suggested: bool
    has_availability: bool = True
    is_mapped_supplier: bool = True


class PurchaseOrderItemInput(BaseModel):
    product_id: UUID
    availability_id: UUID | None = None
    required_quantity: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=3)
    agreed_purchase_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)


class PurchaseOrderCreateRequest(BaseModel):
    farmer_id: UUID
    demand_date: date
    expected_collection_date: date
    expected_collection_time: str | None = Field(default=None, max_length=64)
    pickup_address: str | None = Field(default=None, max_length=500)
    items: list[PurchaseOrderItemInput] = Field(min_length=1, max_length=100)
    send_for_confirmation: bool = True
    is_manual_stock: bool = False
    excess_purchase_reason: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)


class PurchaseOrderItemResponse(BaseModel):
    id: UUID
    product_id: UUID
    availability_id: UUID | None
    product_code: str
    product_name: str
    hindi_name: str
    unit: str
    required_quantity: Decimal
    confirmed_quantity: Decimal | None
    agreed_purchase_price: Decimal
    line_total: Decimal


class PurchaseOrderStatusHistoryResponse(BaseModel):
    id: UUID
    from_status: str | None
    to_status: str
    reason: str | None
    changed_by: UUID | None
    created_at: datetime


class PurchaseOrderSummaryResponse(BaseModel):
    id: UUID
    po_number: str
    farmer_id: UUID
    farmer_code: str
    farmer_name: str
    farmer_mobile: str
    demand_date: date
    expected_collection_date: date
    status: str
    farmer_response: str
    total_amount: Decimal
    item_count: int
    is_manual_stock: bool
    margin_warning: str | None = None
    created_at: datetime


class PurchaseOrderDetailResponse(BaseModel):
    id: UUID
    po_number: str
    farmer_id: UUID
    farmer_code: str
    farmer_name: str
    farmer_mobile: str
    preferred_communication: str
    preferred_language: str
    demand_date: date
    expected_collection_date: date
    expected_collection_time: str | None
    pickup_address: str
    status: str
    farmer_response: str
    response_notes: str | None
    responded_at: datetime | None
    total_amount: Decimal
    is_manual_stock: bool
    excess_purchase_reason: str | None
    margin_warning: str | None
    notes: str | None
    cancellation_reason: str | None
    whatsapp_message_en: str
    whatsapp_message_hi: str
    items: list[PurchaseOrderItemResponse]
    status_history: list[PurchaseOrderStatusHistoryResponse]
    created_at: datetime
    updated_at: datetime


class ItemConfirmationInput(BaseModel):
    item_id: UUID
    confirmed_quantity: Decimal = Field(ge=Decimal("0"), max_digits=12, decimal_places=3)


class FarmerResponseRecordRequest(BaseModel):
    response: Literal["accepted", "partially_accepted", "rejected"]
    item_confirmations: list[ItemConfirmationInput] = Field(default_factory=list, max_length=200)
    notes: str | None = Field(default=None, max_length=500)


class PurchaseOrderTransitionRequest(BaseModel):
    to_status: Literal[
        "awaiting_confirmation",
        "confirmed",
        "ready_for_collection",
        "received",
        "cancelled",
    ]
    reason: str | None = Field(default=None, max_length=500)
