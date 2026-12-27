"""Pydantic schemas for dashboard summary, internal notifications, and company settings."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.core.security import is_safe_url


class NotificationItemResponse(BaseModel):
    id: UUID
    title: str
    message: str
    category: str
    link_href: str | None
    is_read: bool
    read_at: datetime | None
    created_at: datetime


class NotificationListResponse(BaseModel):
    unread_count: int
    items: list[NotificationItemResponse]


class CompanySettingsResponse(BaseModel):
    company_name: str
    logo_url: str | None
    contact_number: str | None
    email: str | None
    business_address: str | None
    currency: str
    timezone: str
    order_cutoff_time: str = "20:00"
    minimum_order_value: Decimal = Decimal("0.00")
    default_packing_mode: str = "farm"
    updated_at: datetime | None = None


class CompanySettingsUpdateRequest(BaseModel):
    company_name: str = Field(min_length=2, max_length=150)
    logo_url: str | None = Field(default=None, max_length=500)
    contact_number: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=255)
    business_address: str | None = Field(default=None, max_length=500)
    currency: str = Field(default="INR", pattern="^INR$")
    timezone: str = Field(default="Asia/Kolkata", pattern="^Asia/Kolkata$")
    order_cutoff_time: str = Field(
        default="20:00", pattern="^([01][0-9]|2[0-3]):[0-5][0-9]$"
    )
    minimum_order_value: Decimal = Field(
        default=Decimal("0.00"), ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    default_packing_mode: str = Field(
        default="farm", pattern="^(farm|central_store)$"
    )

    @field_validator("logo_url")
    @classmethod
    def validate_logo_url(cls, v: str | None) -> str | None:
        if v is not None and not is_safe_url(v):
            raise ValueError("logo_url must be a relative path or an http(s) URL.")
        return v


class DashboardActivityItem(BaseModel):
    id: str
    action: str
    target_entity_type: str
    created_at: datetime


class DashboardAttentionItem(BaseModel):
    key: str
    title: str
    count: int
    href: str
    severity: str = "warning"


class DashboardKpis(BaseModel):
    active_farmers: int | None = None
    active_customers: int | None = None
    today_orders: int | None = None
    today_sales_inr: Decimal | None = None
    procurement_cost_inr: Decimal | None = None
    pending_deliveries: int | None = None
    outstanding_customer_payments_inr: Decimal | None = None
    pending_farmer_payments_inr: Decimal | None = None
    contribution_margin_inr: Decimal | None = None


class DashboardSummaryResponse(BaseModel):
    kpis: DashboardKpis
    produce_availability_listings: int | None = None
    today_orders_summary_available: bool = False
    pending_procurement_summary_available: bool = False
    recent_activity: list[DashboardActivityItem]
    attention_items: list[DashboardAttentionItem]
