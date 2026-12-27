"""API endpoints for unified farm and central-store packing tasks."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.packing import (
    PackingSummaryResponse,
    PackingTaskCreateRequest,
    PackingTaskResponse,
    PackingTaskTransitionRequest,
    PackingWhatsAppMessageResponse,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.packing_service import PackingService

router = APIRouter(prefix="/packing", tags=["Packing Tasks"])


@router.get("/summary", response_model=PackingSummaryResponse)
def get_packing_summary(
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> PackingSummaryResponse:
    return PackingService(db).get_summary()


@router.get("/tasks", response_model=list[PackingTaskResponse])
def list_packing_tasks(
    status_filter: str | None = Query(default=None, alias="status"),
    packing_location_type: str | None = Query(default=None),
    farmer_id: UUID | None = Query(default=None),
    order_id: UUID | None = Query(default=None),
    purchase_order_id: UUID | None = Query(default=None),
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> list[PackingTaskResponse]:
    return PackingService(db).list_tasks(
        status=status_filter,
        packing_location_type=packing_location_type,
        farmer_id=farmer_id,
        order_id=order_id,
        purchase_order_id=purchase_order_id,
    )


@router.get("/tasks/{task_id}", response_model=PackingTaskResponse)
def get_packing_task(
    task_id: UUID,
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> PackingTaskResponse:
    return PackingService(db).get_task(task_id)


@router.post(
    "/tasks",
    response_model=PackingTaskResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_packing_task(
    payload: PackingTaskCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("inventory.manage")),
    db: Session = Depends(get_db_session),
) -> PackingTaskResponse:
    return PackingService(db).create_task(payload, actor)


@router.post("/tasks/{task_id}/issue-materials", response_model=PackingTaskResponse)
def issue_packing_materials(
    task_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("inventory.manage")),
    db: Session = Depends(get_db_session),
) -> PackingTaskResponse:
    return PackingService(db).issue_materials(task_id, actor)


@router.post("/tasks/{task_id}/transition", response_model=PackingTaskResponse)
def transition_packing_task(
    task_id: UUID,
    payload: PackingTaskTransitionRequest,
    actor: AuthenticatedActor = Depends(require_permissions("inventory.manage")),
    db: Session = Depends(get_db_session),
) -> PackingTaskResponse:
    return PackingService(db).transition_status(task_id, payload, actor)


@router.get("/tasks/{task_id}/whatsapp-text", response_model=PackingWhatsAppMessageResponse)
def get_packing_whatsapp_text(
    task_id: UUID,
    lang: str = Query(default="hi", pattern="^(hi|en)$"),
    _: AuthenticatedActor = Depends(require_permissions("inventory.read")),
    db: Session = Depends(get_db_session),
) -> PackingWhatsAppMessageResponse:
    return PackingService(db).build_whatsapp_message(task_id, lang=lang)
