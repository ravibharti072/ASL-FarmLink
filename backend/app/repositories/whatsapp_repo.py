"""Repository for WhatsApp Conversations, Messages, Webhooks, and Automation Triggers."""

from uuid import UUID

from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.whatsapp import (
    AutomationTriggerSetting,
    WhatsAppConversation,
    WhatsAppMessage,
    WhatsAppWebhookEvent,
)

DEFAULT_TRIGGERS = (
    (
        "po_created",
        "Farmer Purchase Order Created",
        "Automatically send WhatsApp purchase order details when a PO awaits confirmation.",
        "asl_farmer_po_request",
    ),
    (
        "po_updated_or_cancelled",
        "Farmer Purchase Order Updated / Cancelled",
        "Notify farmer when a purchase order is updated or cancelled.",
        "asl_farmer_po_update",
    ),
    (
        "po_reminder",
        "Farmer Confirmation Reminder",
        "Send reminder for purchase orders still awaiting farmer confirmation.",
        "asl_farmer_po_reminder",
    ),
    (
        "order_confirmed",
        "Customer Order Confirmed",
        "Send confirmation notification to customer when order is confirmed.",
        "asl_customer_order_confirmed",
    ),
    (
        "order_cancelled",
        "Customer Order Cancelled",
        "Notify customer when an order is cancelled.",
        "asl_customer_order_cancelled",
    ),
    (
        "order_status_updated",
        "Customer Order Status Updated",
        "Notify customer on order packing, dispatch, or delivery updates.",
        "asl_customer_order_status",
    ),
    (
        "order_out_for_delivery",
        "Customer Order Out for Delivery",
        "Notify customer with driver and vehicle details when a route is dispatched.",
        "asl_customer_order_out_for_delivery",
    ),
)


class WhatsAppRepository:
    """SQLAlchemy 2.x repository for WhatsApp inbox and automation triggers."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_conversation_by_id(self, conv_id: UUID) -> WhatsAppConversation | None:
        return self.db.scalar(
            select(WhatsAppConversation)
            .options(selectinload(WhatsAppConversation.messages))
            .where(WhatsAppConversation.id == conv_id)
        )

    def get_conversation_by_phone(self, phone_number: str) -> WhatsAppConversation | None:
        return self.db.scalar(
            select(WhatsAppConversation).where(WhatsAppConversation.phone_number == phone_number)
        )

    def list_conversations(
        self,
        *,
        contact_type: str | None = None,
        search: str | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> tuple[list[WhatsAppConversation], int]:
        stmt = select(WhatsAppConversation).options(selectinload(WhatsAppConversation.messages))
        count_stmt = select(func.count(WhatsAppConversation.id))

        if contact_type:
            stmt = stmt.where(WhatsAppConversation.contact_type == contact_type)
            count_stmt = count_stmt.where(WhatsAppConversation.contact_type == contact_type)
        if search:
            from app.core.security import escape_like

            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                WhatsAppConversation.phone_number.ilike(pat, escape="\\"),
                WhatsAppConversation.display_name.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(desc(WhatsAppConversation.last_message_at)).offset(offset).limit(limit)
            ).all()
        )
        return items, total

    def get_message_by_id(self, message_id: UUID) -> WhatsAppMessage | None:
        return self.db.scalar(
            select(WhatsAppMessage)
            .options(selectinload(WhatsAppMessage.conversation))
            .where(WhatsAppMessage.id == message_id)
        )

    def get_message_by_meta_id(self, meta_message_id: str) -> WhatsAppMessage | None:
        return self.db.scalar(
            select(WhatsAppMessage).where(WhatsAppMessage.meta_message_id == meta_message_id)
        )

    def get_webhook_event(self, event_key: str) -> WhatsAppWebhookEvent | None:
        return self.db.scalar(
            select(WhatsAppWebhookEvent).where(WhatsAppWebhookEvent.event_key == event_key)
        )

    def ensure_default_triggers(self) -> list[AutomationTriggerSetting]:
        existing = {
            t.trigger_key: t for t in self.db.scalars(select(AutomationTriggerSetting)).all()
        }
        for key, name, desc_text, tpl in DEFAULT_TRIGGERS:
            if key not in existing:
                row = AutomationTriggerSetting(
                    trigger_key=key,
                    name=name,
                    description=desc_text,
                    is_enabled=True,
                    template_name=tpl,
                )
                self.db.add(row)
                existing[key] = row
        self.db.flush()
        return [existing[k] for k, _, _, _ in DEFAULT_TRIGGERS]

    def get_trigger(self, trigger_key: str) -> AutomationTriggerSetting | None:
        self.ensure_default_triggers()
        return self.db.scalar(
            select(AutomationTriggerSetting).where(
                AutomationTriggerSetting.trigger_key == trigger_key
            )
        )
