"""Pydantic schemas for Farmer Management (MVP)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

FarmerUnit = Literal["kg", "quintal", "piece", "crate"]
FarmerCommMethod = Literal["whatsapp", "phone_call"]
FarmerLanguage = Literal["hi", "en"]
FarmerStatusType = Literal["active", "inactive"]
FarmerPaymentMethod = Literal["cash", "upi", "bank_transfer"]


class FarmerPaymentDetailInput(BaseModel):
    account_holder_name: str | None = Field(default=None, max_length=150)
    bank_account_number: str | None = Field(default=None, max_length=40)
    ifsc_code: str | None = Field(default=None, max_length=20)
    upi_id: str | None = Field(default=None, max_length=100)
    preferred_payment_method: FarmerPaymentMethod | None = None


class FarmerPaymentDetailResponse(BaseModel):
    account_holder_name: str | None = None
    bank_account_number_masked: str | None = None
    bank_account_number: str | None = None
    ifsc_code: str | None = None
    upi_id: str | None = None
    preferred_payment_method: str | None = None


class FarmerCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    mobile_number: str = Field(min_length=10, max_length=20)
    alternate_mobile_number: str | None = Field(default=None, max_length=20)
    village: str = Field(min_length=2, max_length=120)
    district: str = Field(min_length=2, max_length=120)
    pickup_address: str = Field(min_length=3, max_length=500)
    preferred_communication: FarmerCommMethod = "whatsapp"
    preferred_language: FarmerLanguage = "hi"
    status: FarmerStatusType = "active"
    notes: str | None = Field(default=None, max_length=1000)
    linked_user_id: UUID | None = None
    payment_detail: FarmerPaymentDetailInput | None = None


class FarmerUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    mobile_number: str | None = Field(default=None, min_length=10, max_length=20)
    alternate_mobile_number: str | None = Field(default=None, max_length=20)
    village: str | None = Field(default=None, min_length=2, max_length=120)
    district: str | None = Field(default=None, min_length=2, max_length=120)
    pickup_address: str | None = Field(default=None, min_length=3, max_length=500)
    preferred_communication: FarmerCommMethod | None = None
    preferred_language: FarmerLanguage | None = None
    status: FarmerStatusType | None = None
    notes: str | None = Field(default=None, max_length=1000)
    linked_user_id: UUID | None = None
    payment_detail: FarmerPaymentDetailInput | None = None


class ProduceAvailabilityCreateRequest(BaseModel):
    product_id: UUID | None = None
    product_name: str = Field(min_length=2, max_length=150)
    available_quantity: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=3)
    unit: FarmerUnit
    expected_purchase_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    availability_date: date
    notes: str | None = Field(default=None, max_length=500)


class ProduceAvailabilityUpdateRequest(BaseModel):
    product_id: UUID | None = None
    product_name: str | None = Field(default=None, min_length=2, max_length=150)
    available_quantity: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )
    unit: FarmerUnit | None = None
    expected_purchase_price: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    availability_date: date | None = None
    notes: str | None = Field(default=None, max_length=500)


class ProduceAvailabilityResponse(BaseModel):
    id: UUID
    farmer_id: UUID
    product_id: UUID | None
    product_name: str
    available_quantity: Decimal
    unit: str
    expected_purchase_price: Decimal
    availability_date: date
    notes: str | None
    created_at: datetime
    updated_at: datetime


class FarmerSuppliedProductCreateRequest(BaseModel):
    product_id: UUID


class FarmerSuppliedProductsSyncRequest(BaseModel):
    product_ids: list[UUID] = Field(default_factory=list, max_length=500)


class FarmerSuppliedProductResponse(BaseModel):
    id: UUID
    farmer_id: UUID
    product_id: UUID
    product_code: str
    product_name: str
    hindi_name: str
    base_unit: str
    is_active: bool
    created_at: datetime


class FarmerListItemResponse(BaseModel):
    id: UUID
    farmer_code: str
    full_name: str
    mobile_number: str
    alternate_mobile_number: str | None
    village: str
    district: str
    preferred_communication: str
    preferred_language: str
    status: str
    linked_user_id: UUID | None
    availability_count: int
    supplied_product_count: int = 0
    created_at: datetime


class FarmerDetailResponse(BaseModel):
    id: UUID
    farmer_code: str
    full_name: str
    mobile_number: str
    alternate_mobile_number: str | None
    village: str
    district: str
    pickup_address: str
    preferred_communication: str
    preferred_language: str
    status: str
    notes: str | None
    linked_user_id: UUID | None
    payment_detail: FarmerPaymentDetailResponse | None
    produce_availabilities: list[ProduceAvailabilityResponse]
    supplied_products: list[FarmerSuppliedProductResponse] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class FarmerSummaryResponse(BaseModel):
    total_farmers: int
    active_farmers: int
    inactive_farmers: int
    total_availability_listings: int


class GlobalSearchHit(BaseModel):
    entity_type: Literal["farmer", "customer", "product"]
    id: UUID
    title: str
    subtitle: str
    href: str
