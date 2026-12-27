"""Router for business, GST, wastage, and payables/receivables reports."""

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException
from app.dependencies.auth import require_authenticated_actor
from app.dependencies.db import get_db_session
from app.schemas.reports import (
    GstRegisterResponse,
    PayablesReceivablesResponse,
    PnLReportResponse,
    WastageReportResponse,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.reports_service import ReportsService
from app.utils.datetime import business_today

router = APIRouter(prefix="/reports", tags=["reports"])


def _require_reports_actor(
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
) -> AuthenticatedActor:
    if AuthorizationPolicyService.is_internal_actor(actor) and (
        actor.has_permission("reports.read") or actor.has_permission("finance.read")
    ):
        return actor
    raise ForbiddenException(message="You do not have permission to view business reports.")


def _default_range(start_date: date | None, end_date: date | None) -> tuple[date, date]:
    today = business_today()
    s = start_date or today.replace(day=1)
    e = end_date or today
    return s, e


@router.get("/pnl", response_model=PnLReportResponse)
def get_pnl_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _actor: AuthenticatedActor = Depends(_require_reports_actor),
    db: Session = Depends(get_db_session),
) -> PnLReportResponse:
    s, e = _default_range(start_date, end_date)
    return ReportsService(db).get_pnl_report(s, e)


@router.get("/wastage", response_model=WastageReportResponse)
def get_wastage_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _actor: AuthenticatedActor = Depends(_require_reports_actor),
    db: Session = Depends(get_db_session),
) -> WastageReportResponse:
    s, e = _default_range(start_date, end_date)
    return ReportsService(db).get_wastage_report(s, e)


@router.get("/gst-register", response_model=GstRegisterResponse)
def get_gst_register(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _actor: AuthenticatedActor = Depends(_require_reports_actor),
    db: Session = Depends(get_db_session),
) -> GstRegisterResponse:
    s, e = _default_range(start_date, end_date)
    return ReportsService(db).get_gst_register(s, e)


@router.get("/payables-receivables", response_model=PayablesReceivablesResponse)
def get_payables_receivables(
    _actor: AuthenticatedActor = Depends(_require_reports_actor),
    db: Session = Depends(get_db_session),
) -> PayablesReceivablesResponse:
    return ReportsService(db).get_payables_receivables()
