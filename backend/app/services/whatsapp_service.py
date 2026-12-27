"""Service layer for Meta WhatsApp Cloud API Inbox, Webhooks, and Automation Triggers."""

import math
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from uuid import UUID

from fastapi import status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import AppException, ForbiddenException, NotFoundException
from app.core.logging import get_logger
from app.core.security import normalize_mobile
from app.integrations.whatsapp import MetaWhatsAppClient
from app.models.customer import Customer, CustomerStatus
from app.models.farmer import Farmer, FarmerStatus
from app.models.procurement import PurchaseOrder, PurchaseOrderStatus
from app.models.product import Product, ProductStatus
from app.models.whatsapp import (
    AutomationTriggerSetting,
    WhatsAppConversation,
    WhatsAppMessage,
    WhatsAppWebhookEvent,
)
from app.repositories.whatsapp_repo import WhatsAppRepository
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.procurement import FarmerResponseRecordRequest, ItemConfirmationInput
from app.schemas.whatsapp import (
    AutomationTriggerResponse,
    AutomationTriggerUpdateRequest,
    POReminderDispatchResponse,
    WhatsAppConversationDetailResponse,
    WhatsAppConversationSummaryResponse,
    WhatsAppMessageResponse,
    WhatsAppSendMessageRequest,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.services.system_service import NotificationService
from app.utils.datetime import utc_now

logger = get_logger(__name__)


def _normalize_phone(phone: str) -> str:
    cleaned = "".join(ch for ch in phone.strip() if ch.isdigit() or ch == "+")
    if cleaned.startswith("91") and len(cleaned) == 12:
        return "+" + cleaned
    if len(cleaned) == 10 and cleaned.isdigit():
        return "+91" + cleaned
    return cleaned


class WhatsAppService:
    """Orchestrates WhatsApp Cloud API messaging, webhook parsing, and automation triggers."""

    def __init__(self, db: Session, settings: Settings | None = None) -> None:
        self.db = db
        self.settings = settings or get_settings()
        self.repo = WhatsAppRepository(db)
        self.client = MetaWhatsAppClient.from_settings(self.settings)
        self.notifications = NotificationService(db)
        self.audit = AuditService(db)

    def _identify_contact(self, phone: str) -> tuple[str, UUID | None, UUID | None, str | None]:
        from sqlalchemy import or_

        norm = _normalize_phone(phone)
        alt = normalize_mobile(phone) or norm
        candidates = list({p for p in (norm, alt, phone.strip()) if p})
        tail10_digits = "".join(ch for ch in norm if ch.isdigit())[-10:]

        farmer_conds = [Farmer.mobile_number.in_(candidates)]
        if len(tail10_digits) == 10:
            farmer_conds.append(Farmer.mobile_number.like(f"%{tail10_digits}"))
        farmer = self.db.scalar(
            select(Farmer)
            .where(
                Farmer.deleted_at.is_(None),
                Farmer.status == FarmerStatus.ACTIVE.value,
                or_(*farmer_conds),
            )
            .limit(1)
        )
        if farmer is not None:
            return "farmer", farmer.id, None, farmer.full_name

        customer_conds = [Customer.mobile_number.in_(candidates)]
        if len(tail10_digits) == 10:
            customer_conds.append(Customer.mobile_number.like(f"%{tail10_digits}"))
        customer = self.db.scalar(
            select(Customer)
            .where(
                Customer.deleted_at.is_(None),
                Customer.status == CustomerStatus.ACTIVE.value,
                or_(*customer_conds),
            )
            .limit(1)
        )
        if customer is not None:
            return "customer", None, customer.id, customer.business_name

        return "unknown", None, None, None

    def get_or_create_conversation(self, phone_number: str) -> WhatsAppConversation:
        norm = _normalize_phone(phone_number)
        conv = self.repo.get_conversation_by_phone(norm)
        if conv is None:
            ctype, fid, cid, dname = self._identify_contact(norm)
            conv = WhatsAppConversation(
                phone_number=norm,
                contact_type=ctype,
                farmer_id=fid,
                customer_id=cid,
                display_name=dname,
                opted_in=True,
                unread_count=0,
            )
            self.db.add(conv)
            self.db.flush()
        return conv

    @staticmethod
    def _is_within_24h_window(conv: WhatsAppConversation) -> bool:
        if conv.last_inbound_at is None:
            return False
        from datetime import UTC

        last_in = conv.last_inbound_at
        if last_in.tzinfo is None:
            last_in = last_in.replace(tzinfo=UTC)
        return (utc_now() - last_in) <= timedelta(hours=24)

    def _dispatch_message(
        self,
        *,
        conv: WhatsAppConversation,
        message_type: str,
        body: str,
        template_name: str | None = None,
        language_code: str = "en",
        related_po_id: UUID | None = None,
        related_order_id: UUID | None = None,
        sent_by: UUID | None = None,
    ) -> WhatsAppMessage:
        now = utc_now()
        msg = WhatsAppMessage(
            conversation_id=conv.id,
            direction="outbound",
            message_type=message_type,
            template_name=template_name,
            language_code=language_code,
            body=body[:2000],
            status="queued",
            related_po_id=related_po_id,
            related_order_id=related_order_id,
            sent_by=sent_by,
        )
        self.db.add(msg)
        self.db.flush()

        if not conv.opted_in:
            msg.status = "failed"
            msg.error_message = "Contact has opted out of WhatsApp communications."
        elif message_type == "template" and not (template_name and template_name.strip()):
            msg.status = "failed"
            msg.error_message = "template_name is required for template messages."
        elif message_type == "text" and not self._is_within_24h_window(conv):
            msg.status = "failed"
            msg.error_message = (
                "Outside 24-hour Meta service messaging window; use an approved template."
            )
        else:
            try:
                res = self.client.send_message_sync(
                    recipient_phone=conv.phone_number,
                    message_type="template" if message_type == "template" else "text",
                    body=body,
                    template_name=template_name,
                    language_code=language_code,
                    parameters=[body],
                )
                msg.meta_message_id = res.get("meta_message_id")
                msg.status = res.get("status", "sent")
                msg.error_message = None
            except Exception as exc:
                msg.status = "failed"
                msg.error_message = str(exc)[:480]

        conv.last_message_at = now
        self.db.flush()
        return msg

    def send_manual_message(
        self,
        conv_id: UUID,
        payload: WhatsAppSendMessageRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> WhatsAppMessageResponse:
        conv = self.repo.get_conversation_by_id(conv_id)
        if conv is None:
            raise NotFoundException(message="Conversation not found.")
        msg = self._dispatch_message(
            conv=conv,
            message_type=payload.message_type,
            body=payload.body,
            template_name=payload.template_name,
            language_code=payload.language_code,
            related_po_id=payload.related_po_id,
            related_order_id=payload.related_order_id,
            sent_by=actor.user.id,
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="whatsapp_message",
            target_entity_id=msg.id,
            action="whatsapp.message_sent",
            ip_address=ip_address,
            details={"conversation_id": str(conv.id), "status": msg.status},
        )
        return self._serialize_message(msg)

    def retry_message(
        self,
        message_id: UUID,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> WhatsAppMessageResponse:
        msg = self.repo.get_message_by_id(message_id)
        if msg is None:
            raise NotFoundException(message="Message not found.")
        if msg.direction != "outbound" or msg.status != "failed":
            raise AppException(
                message="Only failed outbound messages can be retried.",
                code="INVALID_RETRY_STATE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        conv = msg.conversation
        msg.retry_count += 1
        is_text = msg.message_type != "template"
        if not conv.opted_in:
            msg.error_message = "Contact has opted out of WhatsApp communications."
        elif not is_text and not (msg.template_name and msg.template_name.strip()):
            msg.error_message = "template_name is required for template messages."
        elif is_text and not self._is_within_24h_window(conv):
            msg.error_message = (
                "Outside 24-hour Meta customer service window. Send an approved template instead."
            )
        else:
            try:
                res = self.client.send_message_sync(
                    recipient_phone=conv.phone_number,
                    message_type="template" if msg.message_type == "template" else "text",
                    body=msg.body,
                    template_name=msg.template_name,
                    language_code=msg.language_code or "en",
                    parameters=[msg.body],
                )
                msg.meta_message_id = res.get("meta_message_id")
                msg.status = res.get("status", "sent")
                msg.error_message = None
            except Exception as exc:
                msg.status = "failed"
                msg.error_message = str(exc)[:480]
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="whatsapp_message",
            target_entity_id=msg.id,
            action="whatsapp.message_retried",
            ip_address=ip_address,
            details={"retry_count": msg.retry_count, "status": msg.status},
        )
        return self._serialize_message(msg)

    def update_consent(
        self,
        conv_id: UUID,
        opted_in: bool,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> WhatsAppConversationSummaryResponse:
        conv = self.repo.get_conversation_by_id(conv_id)
        if conv is None:
            raise NotFoundException(message="Conversation not found.")
        conv.opted_in = opted_in
        conv.consent_updated_at = utc_now()
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="whatsapp_conversation",
            target_entity_id=conv.id,
            action="whatsapp.consent_updated",
            ip_address=ip_address,
            details={"opted_in": opted_in},
        )
        return self._serialize_conversation(conv)

    def verify_webhook(self, mode: str | None, token: str | None, challenge: str | None) -> str:
        import hmac

        expected_token = self.settings.WHATSAPP_WEBHOOK_VERIFY_TOKEN
        if (
            self.settings.WHATSAPP_API_ENABLED
            and self.settings.WHATSAPP_PROVIDER != "disabled"
            and mode == "subscribe"
            and expected_token
            and token
            and hmac.compare_digest(token.encode("utf-8"), expected_token.encode("utf-8"))
            and challenge
        ):
            return challenge
        raise ForbiddenException(message="Invalid WhatsApp webhook verification token.")

    def process_webhook(
        self, raw_body: bytes, signature_header: str | None, payload: dict
    ) -> dict[str, int]:
        if not self.settings.WHATSAPP_API_ENABLED or self.settings.WHATSAPP_PROVIDER == "disabled":
            raise ForbiddenException(message="WhatsApp webhook integration is disabled.")
        if not MetaWhatsAppClient.verify_webhook_signature(
            raw_body, signature_header, self.settings.WHATSAPP_APP_SECRET
        ):
            raise ForbiddenException(message="Invalid X-Hub-Signature-256 webhook signature.")

        _status_rank = {"queued": 0, "failed": 0, "sent": 1, "delivered": 2, "read": 3}
        processed_messages = 0
        processed_statuses = 0
        seen_event_keys: set[str] = set()

        entries = payload.get("entry", [])
        if not isinstance(entries, list):
            return {"processed_messages": 0, "processed_statuses": 0}

        for entry in entries:
            if not isinstance(entry, dict):
                continue
            changes = entry.get("changes", [])
            if not isinstance(changes, list):
                continue
            for change in changes:
                if not isinstance(change, dict):
                    continue
                value = change.get("value", {})
                if not isinstance(value, dict):
                    continue

                statuses = value.get("statuses", [])
                if isinstance(statuses, list):
                    for st in statuses:
                        if not isinstance(st, dict):
                            continue
                        wamid = str(st.get("id") or "").strip()
                        st_val = str(st.get("status") or "").strip()[:24]
                        if not wamid or not st_val:
                            continue
                        event_key = f"status:{wamid}:{st_val}"[:128]
                        if (
                            event_key in seen_event_keys
                            or self.repo.get_webhook_event(event_key) is not None
                        ):
                            continue
                        seen_event_keys.add(event_key)
                        self.db.add(
                            WhatsAppWebhookEvent(
                                event_key=event_key,
                                event_type="status",
                                payload=st,
                                processed=True,
                            )
                        )
                        msg = self.repo.get_message_by_meta_id(wamid)
                        if msg is not None:
                            if _status_rank.get(st_val, 0) >= _status_rank.get(msg.status, 0):
                                msg.status = st_val
                            if st_val == "failed":
                                errs = st.get("errors", [])
                                if isinstance(errs, list) and errs and isinstance(errs[0], dict):
                                    msg.error_message = str(
                                        errs[0].get("title", "Delivery failed")
                                    )[:480]
                        processed_statuses += 1

                messages = value.get("messages", [])
                if isinstance(messages, list):
                    for inc in messages:
                        if not isinstance(inc, dict):
                            continue
                        wamid_raw = inc.get("id")
                        from_raw = inc.get("from")
                        if not isinstance(wamid_raw, str) or not isinstance(from_raw, str):
                            continue
                        wamid = wamid_raw.strip()[:120]
                        from_phone = from_raw.strip()[:24]
                        if not wamid or not from_phone:
                            continue
                        event_key = f"msg:{wamid}"[:128]
                        if (
                            event_key in seen_event_keys
                            or self.repo.get_webhook_event(event_key) is not None
                        ):
                            continue
                        seen_event_keys.add(event_key)
                        text_obj = inc.get("text")
                        button_obj = inc.get("button")
                        inter_obj = inc.get("interactive")
                        btn_reply = (
                            inter_obj.get("button_reply")
                            if isinstance(inter_obj, dict)
                            else None
                        )
                        raw_text = (
                            (text_obj.get("body") if isinstance(text_obj, dict) else None)
                            or (button_obj.get("text") if isinstance(button_obj, dict) else None)
                            or (btn_reply.get("id") if isinstance(btn_reply, dict) else None)
                            or ""
                        )
                        text_body = raw_text.strip() if isinstance(raw_text, str) else ""
                        if not text_body:
                            text_body = "[non-text message]"

                        try:
                            with self.db.begin_nested():
                                self.db.add(
                                    WhatsAppWebhookEvent(
                                        event_key=event_key,
                                        event_type="message",
                                        payload=inc,
                                        processed=True,
                                    )
                                )
                                self._handle_inbound_message(
                                    from_phone=from_phone, wamid=wamid, body=text_body
                                )
                            processed_messages += 1
                        except Exception as exc:
                            logger.warning(
                                "whatsapp_webhook_message_failed",
                                wamid=wamid,
                                exc_type=type(exc).__name__,
                            )

        self.db.flush()
        return {"processed_messages": processed_messages, "processed_statuses": processed_statuses}

    def _handle_inbound_message(self, *, from_phone: str, wamid: str, body: str) -> None:
        now = utc_now()
        conv = self.get_or_create_conversation(from_phone)
        conv.last_inbound_at = now
        conv.last_message_at = now
        conv.unread_count += 1

        upper = body.strip().upper()
        if upper in {"STOP", "UNSUBSCRIBE"}:
            conv.opted_in = False
            conv.consent_updated_at = now

        inbound_msg = WhatsAppMessage(
            conversation_id=conv.id,
            direction="inbound",
            message_type="text",
            body=body[:2000],
            meta_message_id=wamid,
            status="received",
        )
        self.db.add(inbound_msg)
        self.db.flush()

        if conv.contact_type == "farmer" and conv.farmer_id is not None:
            self._handle_farmer_inbound(conv=conv, body=body, inbound_msg=inbound_msg)
        elif conv.contact_type == "customer" and conv.customer_id is not None:
            self._handle_customer_inbound(conv=conv, body=body)
        else:
            self.notifications.create_notification(
                user_id=None,
                title="New WhatsApp Message (Unknown Contact)",
                message=f"{conv.phone_number}: {body[:120]}",
                category="whatsapp",
                link_href="/admin/automation/whatsapp",
            )

    def _handle_farmer_inbound(
        self, *, conv: WhatsAppConversation, body: str, inbound_msg: WhatsAppMessage
    ) -> None:
        from app.services.procurement_service import ProcurementService

        open_po = self.db.scalar(
            select(PurchaseOrder)
            .where(
                PurchaseOrder.farmer_id == conv.farmer_id,
                PurchaseOrder.deleted_at.is_(None),
                PurchaseOrder.status == PurchaseOrderStatus.AWAITING_CONFIRMATION.value,
            )
            .order_by(desc(PurchaseOrder.created_at))
        )
        upper = body.strip().upper()

        if upper in {"REQUEST_CALL", "CALL"}:
            self.notifications.create_notification(
                user_id=None,
                title=f"Farmer Call Requested ({conv.display_name or conv.phone_number})",
                message=f"Farmer requested a callback via WhatsApp: {body[:120]}",
                category="procurement",
                link_href="/admin/automation/whatsapp",
            )
            self._dispatch_message(
                conv=conv,
                message_type="text",
                body=(
                    "Our procurement team will call you shortly. / "
                    "हमारी टीम आपसे शीघ्र ही संपर्क करेगी।"
                ),
                related_po_id=open_po.id if open_po else None,
            )
            return

        if open_po is None:
            return

        inbound_msg.related_po_id = open_po.id
        proc_service = ProcurementService(self.db)
        system_actor = self._system_actor_for_po(open_po)
        if system_actor is None:
            return

        if upper in {"ACCEPT", "YES", "हाँ"}:
            proc_service.record_farmer_response(
                open_po.id,
                FarmerResponseRecordRequest(response="accepted", notes="Accepted via WhatsApp"),
                system_actor,
            )
            self._dispatch_message(
                conv=conv,
                message_type="text",
                body=f"Thank you! PO {open_po.po_number} is confirmed.",
                related_po_id=open_po.id,
            )
        elif upper in {"REJECT", "NO", "नहीं"}:
            proc_service.record_farmer_response(
                open_po.id,
                FarmerResponseRecordRequest(response="rejected", notes="Rejected via WhatsApp"),
                system_actor,
            )
            self._dispatch_message(
                conv=conv,
                message_type="text",
                body=f"PO {open_po.po_number} has been marked rejected. Thank you.",
                related_po_id=open_po.id,
            )
        elif upper.startswith("CHANGE_QTY:") and len(open_po.items) == 1:
            raw_qty = upper.split(":", 1)[1].strip()
            try:
                qty = Decimal(raw_qty)
            except InvalidOperation:
                qty = Decimal("-1")
            item = open_po.items[0]
            if qty.is_finite() and Decimal("0") <= qty <= item.required_quantity:
                proc_service.record_farmer_response(
                    open_po.id,
                    FarmerResponseRecordRequest(
                        response="partially_accepted",
                        item_confirmations=[
                            ItemConfirmationInput(item_id=item.id, confirmed_quantity=qty)
                        ],
                        notes="Quantity updated via WhatsApp",
                    ),
                    system_actor,
                )
                self._dispatch_message(
                    conv=conv,
                    message_type="text",
                    body=f"Updated PO {open_po.po_number} confirmed qty to {qty} {item.unit}.",
                    related_po_id=open_po.id,
                )
            else:
                self.notifications.create_notification(
                    user_id=None,
                    title=f"PO {open_po.po_number} Manual Intervention Needed",
                    message=f"Invalid qty '{raw_qty}' received from {conv.phone_number}.",
                    category="procurement",
                    link_href=f"/admin/procurement/purchase-orders/{open_po.id}",
                )

    def _handle_customer_inbound(self, *, conv: WhatsAppConversation, body: str) -> None:
        upper = body.strip().upper()
        if upper in {"PRICE_LIST", "PRICE", "PRICES", "RATE", "RATES"}:
            products = list(
                self.db.scalars(
                    select(Product).where(
                        Product.deleted_at.is_(None), Product.status == ProductStatus.ACTIVE.value
                    )
                ).all()
            )
            from app.utils.pricing import resolve_current_approved_price

            lines: list[str] = []
            for prod in products[:15]:
                cur = resolve_current_approved_price(prod.prices)
                if cur is not None:
                    lines.append(
                        f"- {prod.name} ({prod.hindi_name}): "
                        f"₹{cur.customer_selling_price}/{prod.base_unit}"
                    )
            reply = (
                "Today's ASL FarmLink Selling Prices:\n" + "\n".join(lines)
                if lines
                else "No published prices available right now."
            )
            self._dispatch_message(conv=conv, message_type="text", body=reply)
            return

        self.notifications.create_notification(
            user_id=None,
            title=f"WhatsApp Inquiry from {conv.display_name or conv.phone_number}",
            message=body[:140],
            category="whatsapp",
            link_href="/admin/automation/whatsapp",
        )

    def _system_actor_for_po(self, po: PurchaseOrder) -> AuthenticatedActor | None:
        from app.models.identity import AccountStatus, User

        if po.created_by is None:
            return None
        user = self.db.scalar(
            select(User).where(
                User.id == po.created_by,
                User.status == AccountStatus.ACTIVE.value,
            )
        )
        if user is None:
            return None
        return AuthenticatedActor(
            user=user,
            session_id=po.id,
            mfa_verified=False,
            role_slugs=frozenset(),
            permissions=frozenset({"procurement.manage", "procurement.read"}),
            scopes=(),
        )

    def trigger_automation(
        self,
        *,
        trigger_key: str,
        phone_number: str,
        body: str,
        language_code: str = "en",
        related_po_id: UUID | None = None,
        related_order_id: UUID | None = None,
    ) -> WhatsAppMessage | None:
        trigger = self.repo.get_trigger(trigger_key)
        if trigger is None or not trigger.is_enabled:
            return None
        if self.settings.WHATSAPP_PROVIDER == "disabled" or not self.settings.WHATSAPP_API_ENABLED:
            return None
        conv = self.get_or_create_conversation(phone_number)
        return self._dispatch_message(
            conv=conv,
            message_type="template",
            template_name=trigger.template_name,
            language_code=language_code,
            body=body,
            related_po_id=related_po_id,
            related_order_id=related_order_id,
        )

    def send_po_reminders(
        self, actor: AuthenticatedActor, ip_address: str | None = None
    ) -> POReminderDispatchResponse:
        trigger = self.repo.get_trigger("po_reminder")
        if trigger is None or not trigger.is_enabled:
            return POReminderDispatchResponse(sent_count=0, failed_count=0)

        open_pos = list(
            self.db.scalars(
                select(PurchaseOrder).where(
                    PurchaseOrder.deleted_at.is_(None),
                    PurchaseOrder.status == PurchaseOrderStatus.AWAITING_CONFIRMATION.value,
                )
            ).all()
        )
        sent = 0
        failed = 0
        for po in open_pos:
            conv = self.get_or_create_conversation(po.farmer.mobile_number)
            msg = self._dispatch_message(
                conv=conv,
                message_type="template",
                template_name=trigger.template_name,
                language_code=po.farmer.preferred_language,
                body=(
                    f"Reminder: Please confirm PO {po.po_number} for "
                    f"{po.expected_collection_date}."
                ),
                related_po_id=po.id,
                sent_by=actor.user.id,
            )
            if msg.status == "failed":
                failed += 1
            else:
                sent += 1

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="whatsapp_reminder",
            target_entity_id=None,
            action="whatsapp.po_reminders_sent",
            ip_address=ip_address,
            details={"sent_count": sent, "failed_count": failed},
        )
        return POReminderDispatchResponse(sent_count=sent, failed_count=failed)

    def list_conversations(
        self,
        *,
        contact_type: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> PaginatedResponse[WhatsAppConversationSummaryResponse]:
        offset = (page - 1) * page_size
        convs, total = self.repo.list_conversations(
            contact_type=contact_type, search=search, offset=offset, limit=page_size
        )
        items = [self._serialize_conversation(c) for c in convs]
        return PaginatedResponse(
            data=items,
            meta=PaginatedMeta(
                page=page,
                page_size=page_size,
                total_items=total,
                total_pages=max(1, math.ceil(total / page_size)) if total else 1,
            ),
        )

    def get_conversation_detail(self, conv_id: UUID) -> WhatsAppConversationDetailResponse:
        conv = self.repo.get_conversation_by_id(conv_id)
        if conv is None:
            raise NotFoundException(message="Conversation not found.")
        conv.unread_count = 0
        self.db.flush()
        sorted_msgs = sorted(conv.messages, key=lambda m: m.created_at)
        return WhatsAppConversationDetailResponse(
            conversation=self._serialize_conversation(conv),
            messages=[self._serialize_message(m) for m in sorted_msgs],
        )

    def list_triggers(self) -> list[AutomationTriggerResponse]:
        rows = self.repo.ensure_default_triggers()
        return [self._serialize_trigger(t) for t in rows]

    def update_trigger(
        self,
        trigger_key: str,
        payload: AutomationTriggerUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> AutomationTriggerResponse:
        row = self.repo.get_trigger(trigger_key)
        if row is None:
            raise NotFoundException(message="Automation trigger not found.")
        row.is_enabled = payload.is_enabled
        if payload.template_name:
            row.template_name = payload.template_name.strip()
        row.updated_by = actor.user.id
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="automation_trigger",
            target_entity_id=row.id,
            action="automation.trigger_updated",
            ip_address=ip_address,
            details={"trigger_key": trigger_key, "is_enabled": row.is_enabled},
        )
        return self._serialize_trigger(row)

    @staticmethod
    def _serialize_conversation(conv: WhatsAppConversation) -> WhatsAppConversationSummaryResponse:
        sorted_msgs = sorted(conv.messages, key=lambda m: m.created_at)
        last_msg = sorted_msgs[-1] if sorted_msgs else None
        has_failed = any(m.status == "failed" for m in sorted_msgs)
        return WhatsAppConversationSummaryResponse(
            id=conv.id,
            phone_number=conv.phone_number,
            contact_type=conv.contact_type,
            farmer_id=conv.farmer_id,
            customer_id=conv.customer_id,
            display_name=conv.display_name,
            opted_in=conv.opted_in,
            last_inbound_at=conv.last_inbound_at,
            last_message_at=conv.last_message_at,
            unread_count=conv.unread_count,
            last_message_preview=last_msg.body[:80] if last_msg else None,
            has_failed_messages=has_failed,
        )

    @staticmethod
    def _serialize_message(msg: WhatsAppMessage) -> WhatsAppMessageResponse:
        return WhatsAppMessageResponse(
            id=msg.id,
            conversation_id=msg.conversation_id,
            direction=msg.direction,
            message_type=msg.message_type,
            template_name=msg.template_name,
            language_code=msg.language_code,
            body=msg.body,
            meta_message_id=msg.meta_message_id,
            status=msg.status,
            error_message=msg.error_message,
            retry_count=msg.retry_count,
            related_po_id=msg.related_po_id,
            related_order_id=msg.related_order_id,
            created_at=msg.created_at,
        )

    @staticmethod
    def _serialize_trigger(row: AutomationTriggerSetting) -> AutomationTriggerResponse:
        return AutomationTriggerResponse(
            trigger_key=row.trigger_key,
            name=row.name,
            description=row.description,
            is_enabled=row.is_enabled,
            template_name=row.template_name,
            updated_at=row.updated_at,
        )
