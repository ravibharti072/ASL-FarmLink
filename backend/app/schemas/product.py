"""Pydantic schemas for Product Management (MVP), categories, unit conversions, and pricing."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.core.security import is_safe_url

ProductBaseUnitLiteral = Literal["kg", "gram", "quintal", "piece", "bunch", "crate"]
ProductStatusLiteral = Literal["active", "inactive"]


class ProductCategoryCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=300)


class ProductCategoryUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=300)
    is_active: bool | None = None


class ProductCategoryResponse(BaseModel):
    id: UUID
    name: str
    slug: str
    description: str | None
    is_active: bool
    created_at: datetime


class ProductPriceCreateRequest(BaseModel):
    farmer_purchase_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    customer_selling_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    reference_mandi_price: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    effective_date: date


class ProductPriceResponse(BaseModel):
    id: UUID
    product_id: UUID
    farmer_purchase_price: Decimal | None = None
    customer_selling_price: Decimal
    reference_mandi_price: Decimal | None = None
    effective_date: date
    is_current: bool
    approval_status: str = "approved"
    farmer_existing_price: Decimal | None = None
    customer_existing_price: Decimal | None = None
    operating_cost_per_unit: Decimal | None = None
    wastage_percent: Decimal | None = None
    min_margin_percent: Decimal | None = None
    estimated_cost_per_unit: Decimal | None = None
    contribution_per_unit: Decimal | None = None
    contribution_margin_percent: Decimal | None = None
    is_override: bool = False
    override_reason: str | None = None
    approved_at: datetime | None = None
    created_at: datetime


class ProductCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    hindi_name: str = Field(min_length=1, max_length=150)
    category_id: UUID
    base_unit: ProductBaseUnitLiteral = "kg"
    status: ProductStatusLiteral = "active"
    image_url: str | None = Field(default=None, max_length=500)
    alternative_names: list[str] = Field(default_factory=list, max_length=30)
    description: str | None = Field(default=None, max_length=1000)
    crate_to_base_factor: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )
    bunch_to_base_factor: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, v: str | None) -> str | None:
        if v is not None and not is_safe_url(v):
            raise ValueError("image_url must be a relative path or an http(s) URL.")
        return v

    @field_validator("alternative_names")
    @classmethod
    def validate_alt_names(cls, v: list[str]) -> list[str]:
        return [s.strip()[:100] for s in v if s and s.strip()][:30]


class ProductUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    hindi_name: str | None = Field(default=None, min_length=1, max_length=150)
    category_id: UUID | None = None
    base_unit: ProductBaseUnitLiteral | None = None
    status: ProductStatusLiteral | None = None
    image_url: str | None = Field(default=None, max_length=500)
    alternative_names: list[str] | None = Field(default=None, max_length=30)
    description: str | None = Field(default=None, max_length=1000)
    crate_to_base_factor: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )
    bunch_to_base_factor: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, v: str | None) -> str | None:
        if v is not None and not is_safe_url(v):
            raise ValueError("image_url must be a relative path or an http(s) URL.")
        return v

    @field_validator("alternative_names")
    @classmethod
    def validate_alt_names(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        return [s.strip()[:100] for s in v if s and s.strip()][:30]


class ProductListItemResponse(BaseModel):
    id: UUID
    product_code: str
    name: str
    hindi_name: str
    category_id: UUID
    category_name: str
    base_unit: str
    status: str
    image_url: str | None
    alternative_names: list[str]
    current_selling_price: Decimal | None = None
    current_purchase_price: Decimal | None = None
    created_at: datetime


class ProductDetailResponse(BaseModel):
    id: UUID
    product_code: str
    name: str
    hindi_name: str
    category_id: UUID
    category_name: str
    base_unit: str
    status: str
    image_url: str | None
    alternative_names: list[str]
    description: str | None
    crate_to_base_factor: Decimal | None
    bunch_to_base_factor: Decimal | None
    current_price: ProductPriceResponse | None
    price_history: list[ProductPriceResponse]
    created_at: datetime
    updated_at: datetime


class UnitConversionRequest(BaseModel):
    product_id: UUID | None = None
    quantity: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=3)
    from_unit: ProductBaseUnitLiteral
    to_unit: ProductBaseUnitLiteral


class UnitConversionResponse(BaseModel):
    quantity: Decimal
    from_unit: str
    converted_quantity: Decimal
    to_unit: str


class ProductCSVImportRequest(BaseModel):
    csv_content: str = Field(min_length=1, max_length=500_000)


class ProductCSVErrorItem(BaseModel):
    row: int
    message: str


class ProductCSVImportResponse(BaseModel):
    created_count: int
    skipped_count: int
    errors: list[ProductCSVErrorItem]
