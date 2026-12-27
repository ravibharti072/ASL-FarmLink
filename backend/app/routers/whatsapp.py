"""API router for Meta WhatsApp Cloud API Webhooks, Inbox, and Automation Triggers."""

import json
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.exceptions import AppException
from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.common import PaginatedResponse
from app.schemas.whatsapp import (
    AutomationTriggerResponse,
    AutomationTriggerUpdateRequest,
    POReminderDispatchResponse,
    WhatsAppConsentUpdateRequest,
    WhatsAppConversationDetailResponse,
    WhatsAppConversationSummaryResponse,
    WhatsAppMessageResponse,
    WhatsAppSendMessageRequest,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.whatsapp_service import WhatsAppService

router = APIRouter(tags=["WhatsApp & Automation"])
_MAX_WEBHOOK_BYTES = 2 * 1024 * 1024


@router.get("/webhooks/whatsapp", response_class=PlainTextResponse)
def verify_whatsapp_webhook(
    hub_mode: str | None = Query(default=None, alias="hub.mode"),
    hub_verify_token: str | None = Query(default=None, alias="hub.verify_token"),
    hub_challenge: str | None = Query(default=None, alias="hub.challenge"),
    db: Session = Depends(get_db_session),
) -> str:
    return WhatsAppService(db).verify_webhook(hub_mode, hub_verify_token, hub_challenge)


@router.post("/webhooks/whatsapp")
async def receive_whatsapp_webhook(
    request: Request,
    db: Session = Depends(get_db_session),
) -> dict[str, int]:
    raw_body = await request.body()
    if len(raw_body) > _MAX_WEBHOOK_BYTES:
        raise AppException(
            message="Webhook payload exceeds maximum allowed size.",
            code="PAYLOAD_TOO_LARGE",
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )
    try:
        payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise AppException(
            message="Malformed JSON webhook payload.",
            code="INVALID_JSON",
            status_code=status.HTTP_400_BAD_REQUEST,
        ) from exc
    if not isinstance(payload, dict):
        raise AppException(
            message="Webhook payload must be a JSON object.",
            code="INVALID_PAYLOAD",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    sig = request.headers.get("X-Hub-Signature-256")
    return await run_in_threadpool(WhatsAppService(db).process_webhook, raw_body, sig, payload)


@router.get(
    "/whatsapp/conversations",
    response_model=PaginatedResponse[WhatsAppConversationSummaryResponse],
)
def list_whatsapp_conversations(
    contact_type: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    _: AuthenticatedActor = Depends(require_permissions("automation.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[WhatsAppConversationSummaryResponse]:
    return WhatsAppService(db).list_conversations(
        contact_type=contact_type, search=search, page=page, page_size=page_size
    )


@router.get(
    "/whatsapp/conversations/{conversation_id}",
    response_model=WhatsAppConversationDetailResponse,
)
def get_whatsapp_conversation(
    conversation_id: UUID,
    _: AuthenticatedActor = Depends(require_permissions("automation.read")),
    db: Session = Depends(get_db_session),
) -> WhatsAppConversationDetailResponse:
    return WhatsAppService(db).get_conversation_detail(conversation_id)


@router.post(
    "/whatsapp/conversations/{conversation_id}/messages",
    response_model=WhatsAppMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def send_whatsapp_message(
    conversation_id: UUID,
    payload: WhatsAppSendMessageRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("automation.manage")),
    db: Session = Depends(get_db_session),
) -> WhatsAppMessageResponse:
    return WhatsAppService(db).send_manual_message(
        conversation_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.patch(
    "/whatsapp/conversations/{conversation_id}/consent",
    response_model=WhatsAppConversationSummaryResponse,
)
def update_whatsapp_consent(
    conversation_id: UUID,
    payload: WhatsAppConsentUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("automation.manage")),
    db: Session = Depends(get_db_session),
) -> WhatsAppConversationSummaryResponse:
    return WhatsAppService(db).update_consent(
        conversation_id,
        payload.opted_in,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/whatsapp/messages/{message_id}/retry", response_model=WhatsAppMessageResponse)
def retry_whatsapp_message(
    message_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("automation.manage")),
    db: Session = Depends(get_db_session),
) -> WhatsAppMessageResponse:
    return WhatsAppService(db).retry_message(
        message_id,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/whatsapp/triggers", response_model=list[AutomationTriggerResponse])
def list_automation_triggers(
    _: AuthenticatedActor = Depends(require_permissions("automation.read")),
    db: Session = Depends(get_db_session),
) -> list[AutomationTriggerResponse]:
    return WhatsAppService(db).list_triggers()


@router.put("/whatsapp/triggers/{trigger_key}", response_model=AutomationTriggerResponse)
def update_automation_trigger(
    trigger_key: str,
    payload: AutomationTriggerUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("automation.manage")),
    db: Session = Depends(get_db_session),
) -> AutomationTriggerResponse:
    return WhatsAppService(db).update_trigger(
        trigger_key,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/whatsapp/reminders/po", response_model=POReminderDispatchResponse)
def send_po_reminders(
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("automation.manage")),
    db: Session = Depends(get_db_session),
) -> POReminderDispatchResponse:
    return WhatsAppService(db).send_po_reminders(
        actor,
        ip_address=request.client.host if request.client else None,
    )
