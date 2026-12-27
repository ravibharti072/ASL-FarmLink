"""WhatsApp Cloud API Inbox, Message History, Webhook Deduplication, and Automation Triggers."""

import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class WhatsAppConversation(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Per-phone WhatsApp conversation thread linked to a Farmer, Customer, or Unknown contact."""

    __tablename__ = "whatsapp_conversations"

    phone_number: Mapped[str] = mapped_column(String(24), unique=True, nullable=False, index=True)
    contact_type: Mapped[str] = mapped_column(
        String(24), nullable=False, default="unknown", index=True
    )
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("farmers.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("customers.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    display_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    opted_in: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    consent_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_inbound_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_message_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    unread_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    messages: Mapped[list["WhatsAppMessage"]] = relationship(
        back_populates="conversation", cascade="all, delete-orphan"
    )


class WhatsAppMessage(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Individual inbound or outbound WhatsApp message with delivery & retry state."""

    __tablename__ = "whatsapp_messages"

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("whatsapp_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    direction: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    message_type: Mapped[str] = mapped_column(String(24), nullable=False, default="text")
    template_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    language_code: Mapped[str | None] = mapped_column(String(16), nullable=True)
    body: Mapped[str] = mapped_column(String(2000), nullable=False)
    meta_message_id: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="queued", index=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    related_po_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("purchase_orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    related_order_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("orders.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    sent_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)

    conversation: Mapped[WhatsAppConversation] = relationship(back_populates="messages")


class WhatsAppWebhookEvent(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Deduplication log for incoming Meta WhatsApp webhook events."""

    __tablename__ = "whatsapp_webhook_events"

    event_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    processed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class AutomationTriggerSetting(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Configurable per-event WhatsApp automation trigger toggles."""

    __tablename__ = "automation_trigger_settings"

    trigger_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(String(500), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    template_name: Mapped[str] = mapped_column(String(100), nullable=False)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
