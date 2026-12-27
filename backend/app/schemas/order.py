"""Pydantic schemas for Customer Portal and Order Management (MVP)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

OrderSourceLiteral = Literal["web_portal", "whatsapp", "phone_call", "manual"]
OrderStatusLiteral = Literal[
    "pending", "confirmed", "processing", "packed", "dispatched", "delivered", "cancelled"
]
PaymentStatusLiteral = Literal["unpaid", "partially_paid", "paid"]
PaymentMethodLiteral = Literal["cash", "upi", "bank_transfer"]


class OrderItemInput(BaseModel):
    product_id: UUID
    quantity: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=3)


class OrderCreateRequest(BaseModel):
    customer_id: UUID | None = None
    source: OrderSourceLiteral = "web_portal"
    items: list[OrderItemInput] = Field(min_length=1, max_length=200)
    requested_delivery_date: date
    requested_delivery_time: str | None = Field(default=None, max_length=64)
    delivery_address: str | None = Field(default=None, max_length=500)
    payment_method: PaymentMethodLiteral | None = None
    discount_amount: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    delivery_charges: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    customer_notes: str | None = Field(default=None, max_length=1000)
    cutoff_overridden: bool = False
    cutoff_override_reason: str | None = Field(default=None, max_length=500)
    idempotency_key: str | None = Field(default=None, max_length=64)


class OrderUpdatePendingRequest(BaseModel):
    items: list[OrderItemInput] | None = Field(default=None, min_length=1, max_length=200)
    requested_delivery_date: date | None = None
    requested_delivery_time: str | None = Field(default=None, max_length=64)
    delivery_address: str | None = Field(default=None, min_length=3, max_length=500)
    payment_method: PaymentMethodLiteral | None = None
    discount_amount: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    delivery_charges: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    customer_notes: str | None = Field(default=None, max_length=1000)


class OrderStatusTransitionRequest(BaseModel):
    to_status: Literal["confirmed", "processing", "packed", "dispatched", "delivered", "cancelled"]
    reason: str | None = Field(default=None, max_length=500)


class OrderItemResponse(BaseModel):
    id: UUID
    product_id: UUID
    product_code: str
    product_name: str
    hindi_name: str
    unit: str
    quantity: Decimal
    unit_selling_price: Decimal
    line_total: Decimal


class OrderStatusHistoryResponse(BaseModel):
    id: UUID
    from_status: str | None
    to_status: str
    reason: str | None
    changed_by: UUID | None
    created_at: datetime


class OrderSummaryItemResponse(BaseModel):
    id: UUID
    order_number: str
    customer_id: UUID
    customer_code: str
    customer_name: str
    source: str
    status: str
    payment_status: str
    subtotal_amount: Decimal
    discount_amount: Decimal
    delivery_charges: Decimal
    total_amount: Decimal
    requested_delivery_date: date
    requested_delivery_time: str | None
    item_count: int
    created_at: datetime


class OrderDetailResponse(BaseModel):
    id: UUID
    order_number: str
    customer_id: UUID
    customer_code: str
    customer_name: str
    customer_mobile: str
    source: str
    status: str
    payment_status: str
    subtotal_amount: Decimal
    discount_amount: Decimal
    delivery_charges: Decimal
    total_amount: Decimal
    requested_delivery_date: date
    requested_delivery_time: str | None
    delivery_address: str
    payment_method: str
    customer_notes: str | None
    cancellation_reason: str | None
    cutoff_overridden: bool
    cutoff_override_reason: str | None
    items: list[OrderItemResponse]
    status_history: list[OrderStatusHistoryResponse]
    confirmed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ProductDemandSummaryItem(BaseModel):
    product_id: UUID
    product_code: str
    product_name: str
    hindi_name: str
    unit: str
    total_quantity: Decimal
    order_count: int
    total_sales_amount: Decimal


class DailyOrderSummaryResponse(BaseModel):
    target_date: date
    total_orders: int
    pending_orders: int
    confirmed_orders: int
    total_sales_amount: Decimal
    product_totals: list[ProductDemandSummaryItem]


class CustomerPortalProfileResponse(BaseModel):
    customer_id: UUID
    customer_code: str
    business_name: str
    contact_person_name: str
    mobile_number: str
    email: str | None
    customer_type: str
    delivery_address: str
    preferred_delivery_time: str | None
    delivery_instructions: str | None
    preferred_payment_method: str
    payment_terms: str
    credit_limit: Decimal | None
    status: str


class CustomerPortalProfileUpdateRequest(BaseModel):
    delivery_address: str | None = Field(default=None, min_length=3, max_length=500)
    preferred_delivery_time: str | None = Field(default=None, max_length=64)
    delivery_instructions: str | None = Field(default=None, max_length=500)
    preferred_payment_method: PaymentMethodLiteral | None = None
