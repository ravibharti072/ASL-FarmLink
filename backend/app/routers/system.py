"""API endpoints for dashboard summary, internal notifications, and company settings."""

from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.dependencies.auth import require_authenticated_actor, require_permissions
from app.dependencies.db import get_db_session
from app.schemas.system import (
    CompanySettingsResponse,
    CompanySettingsUpdateRequest,
    DashboardSummaryResponse,
    NotificationItemResponse,
    NotificationListResponse,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.system_service import (
    CompanySettingsService,
    DashboardService,
    NotificationService,
)

router = APIRouter(tags=["Dashboard, Notifications & Settings"])


@router.get("/dashboard/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> DashboardSummaryResponse:
    return DashboardService(db).get_summary(actor)


@router.get("/notifications", response_model=NotificationListResponse)
def list_notifications(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> NotificationListResponse:
    include_broadcast = AuthorizationPolicyService.is_internal_actor(actor)
    items, unread = NotificationService(db).list_user_notifications(
        actor.user.id, include_broadcast=include_broadcast
    )
    return NotificationListResponse(
        unread_count=unread,
        items=[
            NotificationItemResponse(
                id=n.id,
                title=n.title,
                message=n.message,
                category=n.category,
                link_href=n.link_href,
                is_read=n.is_read,
                read_at=n.read_at,
                created_at=n.created_at,
            )
            for n in items
        ],
    )


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: UUID,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> dict[str, str]:
    include_broadcast = AuthorizationPolicyService.is_internal_actor(actor)
    NotificationService(db).mark_read(
        notification_id, actor.user.id, include_broadcast=include_broadcast
    )
    return {"message": "Notification marked as read."}


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> dict[str, int]:
    include_broadcast = AuthorizationPolicyService.is_internal_actor(actor)
    count = NotificationService(db).mark_all_read(
        actor.user.id, include_broadcast=include_broadcast
    )
    return {"marked_read": count}


@router.get("/settings/company", response_model=CompanySettingsResponse)
def get_company_settings(
    _: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> CompanySettingsResponse:
    row = CompanySettingsService(db).get_settings()
    return CompanySettingsResponse(
        company_name=row.company_name,
        logo_url=row.logo_url,
        contact_number=row.contact_number,
        email=row.email,
        business_address=row.business_address,
        currency=row.currency,
        timezone=row.timezone,
        order_cutoff_time=row.order_cutoff_time,
        minimum_order_value=row.minimum_order_value,
        default_packing_mode=row.default_packing_mode,
        updated_at=row.updated_at,
    )


@router.put("/settings/company", response_model=CompanySettingsResponse)
def update_company_settings(
    payload: CompanySettingsUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("settings.manage")),
    db: Session = Depends(get_db_session),
) -> CompanySettingsResponse:
    row = CompanySettingsService(db).update_settings(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return CompanySettingsResponse(
        company_name=row.company_name,
        logo_url=row.logo_url,
        contact_number=row.contact_number,
        email=row.email,
        business_address=row.business_address,
        currency=row.currency,
        timezone=row.timezone,
        order_cutoff_time=row.order_cutoff_time,
        minimum_order_value=row.minimum_order_value,
        default_packing_mode=row.default_packing_mode,
        updated_at=row.updated_at,
    )
