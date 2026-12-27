"""Pydantic schemas for delivery dispatch routes, stops, and driver portal."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

RouteStatusLiteral = Literal["planned", "dispatched", "in_transit", "completed", "cancelled"]
StopStatusLiteral = Literal["pending", "out_for_delivery", "delivered", "failed"]


class DispatchSummaryResponse(BaseModel):
    routes_today: int
    active_routes: int
    stops_delivered_today: int
    stops_pending_today: int


class DriverOptionResponse(BaseModel):
    id: UUID
    full_name: str
    mobile_number: str | None = None
    email: str | None = None


class RouteLoadItemResponse(BaseModel):
    product_id: UUID
    product_code: str
    product_name: str
    hindi_name: str
    unit: str
    total_quantity: Decimal
    order_count: int


class RouteLoadSummaryResponse(BaseModel):
    route_id: UUID
    route_code: str
    total_orders: int
    total_crates_dispatched: int
    total_cod_expected: Decimal
    items: list[RouteLoadItemResponse] = Field(default_factory=list)


class DeliveryStopCreateRequest(BaseModel):
    order_id: UUID | None = None
    customer_id: UUID | None = None
    stop_sequence: int | None = Field(default=None, ge=1, le=10000)
    contact_name: str = Field(..., min_length=1, max_length=120)
    contact_phone: str | None = Field(default=None, max_length=32)
    address_snapshot: str = Field(..., min_length=1, max_length=500)
    crates_dispatched: int = Field(default=0, ge=0, le=100000)
    cod_expected_amount: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )


class DeliveryRouteCreateRequest(BaseModel):
    delivery_date: date
    driver_user_id: UUID | None = None
    driver_name: str = Field(..., min_length=1, max_length=120)
    driver_phone: str | None = Field(default=None, max_length=32)
    vehicle_number: str | None = Field(default=None, max_length=48)
    notes: str | None = Field(default=None, max_length=500)
    stops: list[DeliveryStopCreateRequest] = Field(default_factory=list, max_length=200)


class DeliveryRouteUpdateRequest(BaseModel):
    delivery_date: date | None = None
    driver_user_id: UUID | None = None
    driver_name: str | None = Field(default=None, min_length=1, max_length=120)
    driver_phone: str | None = Field(default=None, max_length=32)
    vehicle_number: str | None = Field(default=None, max_length=48)
    notes: str | None = Field(default=None, max_length=500)


class RouteStatusUpdateRequest(BaseModel):
    status: RouteStatusLiteral
    reason: str | None = Field(default=None, max_length=500)


class StopStatusUpdateRequest(BaseModel):
    status: StopStatusLiteral
    recipient_name: str | None = Field(default=None, max_length=120)
    pod_notes: str | None = Field(default=None, max_length=500)
    crates_dispatched: int | None = Field(default=None, ge=0, le=100000)
    crates_returned: int | None = Field(default=None, ge=0, le=100000)
    cod_expected_amount: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    cod_collected_amount: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )


class DeliveryStopResponse(BaseModel):
    id: UUID
    route_id: UUID
    order_id: UUID | None
    customer_id: UUID | None
    stop_sequence: int
    contact_name: str
    contact_phone: str | None
    address_snapshot: str
    status: str
    recipient_name: str | None
    pod_notes: str | None
    crates_dispatched: int = 0
    crates_returned: int = 0
    cod_expected_amount: Decimal = Decimal("0.00")
    cod_collected_amount: Decimal = Decimal("0.00")
    delivered_at: datetime | None


class DeliveryRouteResponse(BaseModel):
    id: UUID
    route_code: str
    delivery_date: date
    driver_user_id: UUID | None
    driver_name: str
    driver_phone: str | None
    vehicle_number: str | None
    status: str
    notes: str | None
    cancellation_reason: str | None = None
    dispatched_at: datetime | None
    completed_at: datetime | None
    stops: list[DeliveryStopResponse] = Field(default_factory=list)
    created_at: datetime
