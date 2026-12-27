"""Pydantic schemas for Market Price Management and Pricing Engine (MVP)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.product import ProductPriceResponse


class DailyMarketPriceItemInput(BaseModel):
    product_id: UUID
    price_date: date
    farmer_existing_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    mandi_wholesale_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    customer_existing_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    market_name: str = Field(min_length=1, max_length=150)
    source_type: str = Field(default="manual", max_length=40)
    notes: str | None = Field(default=None, max_length=500)


class BulkMarketPriceUpsertRequest(BaseModel):
    items: list[DailyMarketPriceItemInput] = Field(min_length=1, max_length=200)


class DailyMarketPriceResponse(BaseModel):
    id: UUID
    product_id: UUID
    product_code: str
    product_name: str
    hindi_name: str
    base_unit: str
    price_date: date
    farmer_existing_price: Decimal
    mandi_wholesale_price: Decimal
    customer_existing_price: Decimal
    market_name: str
    source_type: str
    notes: str | None
    created_at: datetime


class ProductPricingRuleUpsertRequest(BaseModel):
    target_farmer_benefit_rs: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    target_customer_discount_rs: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    estimated_operating_cost_per_unit: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    estimated_wastage_percent: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), lt=Decimal("100"), max_digits=6, decimal_places=2
    )
    min_margin_percent: Decimal = Field(
        default=Decimal("10.00"), ge=Decimal("0"), lt=Decimal("100"), max_digits=6, decimal_places=2
    )


class ProductPricingRuleResponse(BaseModel):
    product_id: UUID
    target_farmer_benefit_rs: Decimal
    target_customer_discount_rs: Decimal
    estimated_operating_cost_per_unit: Decimal
    estimated_wastage_percent: Decimal
    min_margin_percent: Decimal
    updated_at: datetime | None = None


class PricingCalculationMetrics(BaseModel):
    farmer_benefit_rs: Decimal | None = None
    farmer_benefit_percent: Decimal | None = None
    customer_savings_rs: Decimal | None = None
    customer_savings_percent: Decimal | None = None
    estimated_cost_per_unit: Decimal
    contribution_per_unit: Decimal
    contribution_margin_percent: Decimal
    is_negative_margin: bool
    is_below_min_margin: bool


class PriceSuggestionResponse(BaseModel):
    product_id: UUID
    suggested_purchase_price: Decimal
    suggested_selling_price: Decimal
    minimum_viable_selling_price: Decimal | None = None
    objectives_met: bool
    warning_message: str | None = None
    metrics: PricingCalculationMetrics


class PricingProposalItemInput(BaseModel):
    product_id: UUID
    farmer_purchase_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    customer_selling_price: Decimal = Field(ge=Decimal("0"), max_digits=14, decimal_places=2)
    effective_date: date
    operating_cost_per_unit: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    wastage_percent: Decimal | None = Field(
        default=None, ge=Decimal("0"), lt=Decimal("100"), max_digits=6, decimal_places=2
    )
    min_margin_percent: Decimal | None = Field(
        default=None, ge=Decimal("0"), lt=Decimal("100"), max_digits=6, decimal_places=2
    )
    is_override: bool = False
    override_reason: str | None = Field(default=None, max_length=500)
    publish_immediately: bool = False


class BulkPricingProposalRequest(BaseModel):
    items: list[PricingProposalItemInput] = Field(min_length=1, max_length=200)


class PriceApprovalActionRequest(BaseModel):
    action: Literal["approve", "reject"]
    reason: str | None = Field(default=None, max_length=500)


class PricingWorkspaceRowResponse(BaseModel):
    product_id: UUID
    product_code: str
    product_name: str
    hindi_name: str
    category_name: str
    base_unit: str
    status: str
    latest_market_price: DailyMarketPriceResponse | None = None
    rule: ProductPricingRuleResponse
    suggestion: PriceSuggestionResponse | None = None
    current_price: ProductPriceResponse | None = None
    pending_price: ProductPriceResponse | None = None
    farmer_availability_count: int = 0
    latest_farmer_expected_price: Decimal | None = None


class PricingHistoryItemResponse(BaseModel):
    price: ProductPriceResponse
    product_code: str
    product_name: str
    hindi_name: str
    base_unit: str
