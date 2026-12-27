"""Pydantic schemas for Customer Management (MVP)."""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

CustomerTypeLiteral = Literal[
    "restaurant",
    "hotel",
    "cafe",
    "caterer",
    "street_food_vendor",
    "vegetable_seller",
    "fruit_seller",
    "other",
]
OrderingMethodLiteral = Literal["whatsapp", "phone_call", "web_portal"]
CustomerStatusLiteral = Literal["active", "inactive"]
CustomerPaymentMethodLiteral = Literal["cash", "upi", "bank_transfer"]
PaymentTermsLiteral = Literal["immediate", "daily", "weekly", "credit"]


class CustomerCreateRequest(BaseModel):
    business_name: str = Field(min_length=2, max_length=200)
    contact_person_name: str = Field(min_length=2, max_length=150)
    mobile_number: str = Field(min_length=10, max_length=20)
    alternate_mobile_number: str | None = Field(default=None, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    customer_type: CustomerTypeLiteral = "restaurant"
    delivery_address: str = Field(min_length=3, max_length=500)
    gps_location: str | None = Field(default=None, max_length=120)
    gstin: str | None = Field(default=None, max_length=20)
    preferred_ordering_method: OrderingMethodLiteral = "whatsapp"
    status: CustomerStatusLiteral = "active"
    notes: str | None = Field(default=None, max_length=1000)

    preferred_delivery_time: str | None = Field(default=None, max_length=64)
    delivery_instructions: str | None = Field(default=None, max_length=500)
    preferred_payment_method: CustomerPaymentMethodLiteral = "upi"
    payment_terms: PaymentTermsLiteral = "immediate"
    credit_limit: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    payment_due_days: int | None = Field(default=None, ge=0, le=365)

    @model_validator(mode="after")
    def validate_credit_fields(self) -> "CustomerCreateRequest":
        if self.payment_terms != "credit":
            self.credit_limit = None
            self.payment_due_days = None
        return self


class CustomerUpdateRequest(BaseModel):
    business_name: str | None = Field(default=None, min_length=2, max_length=200)
    contact_person_name: str | None = Field(default=None, min_length=2, max_length=150)
    mobile_number: str | None = Field(default=None, min_length=10, max_length=20)
    alternate_mobile_number: str | None = Field(default=None, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    customer_type: CustomerTypeLiteral | None = None
    delivery_address: str | None = Field(default=None, min_length=3, max_length=500)
    gps_location: str | None = Field(default=None, max_length=120)
    gstin: str | None = Field(default=None, max_length=20)
    preferred_ordering_method: OrderingMethodLiteral | None = None
    status: CustomerStatusLiteral | None = None
    notes: str | None = Field(default=None, max_length=1000)

    preferred_delivery_time: str | None = Field(default=None, max_length=64)
    delivery_instructions: str | None = Field(default=None, max_length=500)
    preferred_payment_method: CustomerPaymentMethodLiteral | None = None
    payment_terms: PaymentTermsLiteral | None = None
    credit_limit: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    payment_due_days: int | None = Field(default=None, ge=0, le=365)


class CustomerListItemResponse(BaseModel):
    id: UUID
    customer_code: str
    business_name: str
    contact_person_name: str
    mobile_number: str
    email: str | None
    customer_type: str
    preferred_ordering_method: str
    payment_terms: str
    status: str
    linked_user_id: UUID | None
    created_at: datetime


class CustomerDetailResponse(BaseModel):
    id: UUID
    customer_code: str
    business_name: str
    contact_person_name: str
    mobile_number: str
    alternate_mobile_number: str | None
    email: str | None
    customer_type: str
    delivery_address: str
    gps_location: str | None
    gstin: str | None
    preferred_ordering_method: str
    status: str
    notes: str | None
    preferred_delivery_time: str | None
    delivery_instructions: str | None
    preferred_payment_method: str
    payment_terms: str
    credit_limit: Decimal | None
    payment_due_days: int | None
    linked_user_id: UUID | None
    linked_user_status: str | None = None
    created_at: datetime
    updated_at: datetime


class DuplicateCustomerMatch(BaseModel):
    id: UUID
    customer_code: str
    business_name: str
    mobile_number: str
    gstin: str | None
    match_reason: str


class CustomerAccountProvisionRequest(BaseModel):
    password: str = Field(min_length=10, max_length=128)
    preferred_language: Literal["en", "hi"] = "en"


class CustomerAccountResetResponse(BaseModel):
    message: str
    reset_token: str | None = None


class CustomerCSVImportRequest(BaseModel):
    csv_content: str = Field(min_length=1, max_length=500_000)


class CustomerCSVErrorItem(BaseModel):
    row: int
    message: str


class CustomerCSVImportResponse(BaseModel):
    created_count: int
    skipped_count: int
    errors: list[CustomerCSVErrorItem]
