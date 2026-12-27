"""Security administration endpoints for audit logs and security events."""

import math
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.roles import AuditLogItemSchema, SecurityEventItemSchema
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor

router = APIRouter(tags=["Security & Audit"])


@router.get("/audit-logs", response_model=PaginatedResponse[AuditLogItemSchema])
def list_audit_logs(
    actor_id: UUID | None = Query(default=None),
    target_entity_id: str | None = Query(default=None),
    action: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: AuthenticatedActor = Depends(require_permissions("audit_logs.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[AuditLogItemSchema]:
    offset = (page - 1) * page_size
    logs, total = AuditService(db).list_audit_logs(
        actor_id=actor_id,
        target_entity_id=target_entity_id,
        action=action,
        offset=offset,
        limit=page_size,
    )
    return PaginatedResponse(
        data=[
            AuditLogItemSchema(
                id=log.id,
                actor_id=log.actor_id,
                target_entity_type=log.target_entity_type,
                target_entity_id=log.target_entity_id,
                action=log.action,
                result=log.result,
                request_id=log.request_id,
                ip_address=log.ip_address,
                details=log.details,
                created_at=log.created_at,
            )
            for log in logs
        ],
        meta=PaginatedMeta(
            page=page,
            page_size=page_size,
            total_items=total,
            total_pages=max(1, math.ceil(total / page_size)),
        ),
    )


@router.get("/security-events", response_model=PaginatedResponse[SecurityEventItemSchema])
def list_security_events(
    user_id: UUID | None = Query(default=None),
    event_type: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: AuthenticatedActor = Depends(require_permissions("security_events.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[SecurityEventItemSchema]:
    offset = (page - 1) * page_size
    events, total = AuditService(db).list_security_events(
        user_id=user_id,
        event_type=event_type,
        severity=severity,
        offset=offset,
        limit=page_size,
    )
    return PaginatedResponse(
        data=[
            SecurityEventItemSchema(
                id=ev.id,
                user_id=ev.user_id,
                event_type=ev.event_type,
                severity=ev.severity,
                ip_address=ev.ip_address,
                request_id=ev.request_id,
                metadata_json=ev.metadata_json,
                created_at=ev.created_at,
            )
            for ev in events
        ],
        meta=PaginatedMeta(
            page=page,
            page_size=page_size,
            total_items=total,
            total_pages=max(1, math.ceil(total / page_size)),
        ),
    )
