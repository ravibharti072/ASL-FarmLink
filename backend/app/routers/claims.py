"""API endpoints for quality claims, returns, and GST credit notes."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException
from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.claim import (
    ClaimCreateRequest,
    ClaimResolveRequest,
    ClaimResponse,
    ClaimsSummaryResponse,
    CreditNoteCreateRequest,
    CreditNoteResponse,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.claim_service import ClaimService

router = APIRouter(prefix="/claims", tags=["Claims & Credit Notes"])


def _require_internal_finance_read(
    actor: AuthenticatedActor = Depends(require_permissions("finance.read")),
) -> AuthenticatedActor:
    if not AuthorizationPolicyService.is_internal_actor(actor):
        raise ForbiddenException(
            message="Claims and credit notes are restricted to internal staff."
        )
    return actor


@router.get("/summary", response_model=ClaimsSummaryResponse)
def get_claims_summary(
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> ClaimsSummaryResponse:
    return ClaimService(db).get_summary()


@router.get("", response_model=list[ClaimResponse])
def list_claims(
    status_filter: str | None = Query(default=None, alias="status"),
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> list[ClaimResponse]:
    return ClaimService(db).list_claims(status_filter=status_filter)


@router.post("", response_model=ClaimResponse, status_code=status.HTTP_201_CREATED)
def create_claim(
    payload: ClaimCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("finance.manage")),
    db: Session = Depends(get_db_session),
) -> ClaimResponse:
    return ClaimService(db).create_claim(payload, actor)


@router.post("/{claim_id}/resolve", response_model=ClaimResponse)
def resolve_claim(
    claim_id: UUID,
    payload: ClaimResolveRequest,
    actor: AuthenticatedActor = Depends(require_permissions("finance.manage")),
    db: Session = Depends(get_db_session),
) -> ClaimResponse:
    return ClaimService(db).resolve_claim(claim_id, payload, actor)


@router.get("/credit-notes", response_model=list[CreditNoteResponse])
def list_credit_notes(
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> list[CreditNoteResponse]:
    return ClaimService(db).list_credit_notes()


@router.post(
    "/credit-notes",
    response_model=CreditNoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def issue_credit_note(
    payload: CreditNoteCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("finance.manage")),
    db: Session = Depends(get_db_session),
) -> CreditNoteResponse:
    return ClaimService(db).issue_credit_note(payload, actor)
