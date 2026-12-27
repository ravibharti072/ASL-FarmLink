"""Pydantic schemas for Farmer Portal and WhatsApp Integration (MVP)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class FarmerPortalProfileResponse(BaseModel):
    farmer_id: UUID
    farmer_code: str
    full_name: str
    mobile_number: str
    village: str
    district: str
    pickup_address: str
    preferred_communication: str
    preferred_language: str
    status: str


class FarmerPortalAvailabilityUpdateRequest(BaseModel):
    available_quantity: Decimal | None = Field(
        default=None, gt=Decimal("0"), max_digits=12, decimal_places=3
    )
    expected_purchase_price: Decimal | None = Field(
        default=None, ge=Decimal("0"), max_digits=14, decimal_places=2
    )
    availability_date: date | None = None
    notes: str | None = Field(default=None, max_length=500)


class FarmerAccountProvisionRequest(BaseModel):
    password: str = Field(min_length=10, max_length=128)
    preferred_language: Literal["hi", "en"] = "hi"


class WhatsAppMessageResponse(BaseModel):
    id: UUID
    conversation_id: UUID
    direction: str
    message_type: str
    template_name: str | None
    language_code: str | None
    body: str
    meta_message_id: str | None
    status: str
    error_message: str | None
    retry_count: int
    related_po_id: UUID | None
    related_order_id: UUID | None
    created_at: datetime


class WhatsAppConversationSummaryResponse(BaseModel):
    id: UUID
    phone_number: str
    contact_type: str
    farmer_id: UUID | None
    customer_id: UUID | None
    display_name: str | None
    opted_in: bool
    last_inbound_at: datetime | None
    last_message_at: datetime | None
    unread_count: int
    last_message_preview: str | None = None
    has_failed_messages: bool = False


class WhatsAppConversationDetailResponse(BaseModel):
    conversation: WhatsAppConversationSummaryResponse
    messages: list[WhatsAppMessageResponse]


class WhatsAppSendMessageRequest(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    message_type: Literal["text", "template"] = "text"
    template_name: str | None = Field(default=None, max_length=100)
    language_code: str = Field(default="en", max_length=16)
    related_po_id: UUID | None = None
    related_order_id: UUID | None = None

    @model_validator(mode="after")
    def validate_template_name(self) -> "WhatsAppSendMessageRequest":
        if self.message_type == "template" and not (
            self.template_name and self.template_name.strip()
        ):
            raise ValueError("template_name is required when message_type is 'template'.")
        return self


class WhatsAppConsentUpdateRequest(BaseModel):
    opted_in: bool


class AutomationTriggerResponse(BaseModel):
    trigger_key: str
    name: str
    description: str
    is_enabled: bool
    template_name: str
    updated_at: datetime | None = None


class AutomationTriggerUpdateRequest(BaseModel):
    is_enabled: bool
    template_name: str | None = Field(default=None, min_length=2, max_length=100)


class POReminderDispatchResponse(BaseModel):
    sent_count: int
    failed_count: int
