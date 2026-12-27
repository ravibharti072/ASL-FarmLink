"""API endpoints for invoicing, GST billing, customer payments, farmer payouts, and ledger."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException
from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.finance import (
    CustomerPaymentCreateRequest,
    FarmerLedgerResponse,
    FarmerPayoutCreateRequest,
    FarmerPayoutMarkPaidRequest,
    FarmerPayoutResponse,
    FinanceSummaryResponse,
    InvoiceCreateRequest,
    InvoiceResponse,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.finance_service import FinanceService

router = APIRouter(prefix="/finance", tags=["Finance, Invoicing & Payouts"])


def _require_internal_finance_read(
    actor: AuthenticatedActor = Depends(require_permissions("finance.read")),
) -> AuthenticatedActor:
    if not AuthorizationPolicyService.is_internal_actor(actor):
        raise ForbiddenException(
            message="Platform finance endpoints are restricted to internal staff."
        )
    return actor


@router.get("/summary", response_model=FinanceSummaryResponse)
def get_finance_summary(
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> FinanceSummaryResponse:
    return FinanceService(db).get_summary()


@router.get("/options/customers")
def list_finance_customer_options(
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=200, ge=1, le=500),
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> list[dict[str, str]]:
    return FinanceService(db).list_customer_options(search=search, limit=limit)


@router.get("/options/farmers")
def list_finance_farmer_options(
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=200, ge=1, le=500),
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> list[dict[str, str]]:
    return FinanceService(db).list_farmer_options(search=search, limit=limit)


@router.get("/invoices", response_model=list[InvoiceResponse])
def list_invoices(
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> list[InvoiceResponse]:
    return FinanceService(db).list_invoices()


@router.post("/invoices", response_model=InvoiceResponse, status_code=status.HTTP_201_CREATED)
def create_invoice(
    payload: InvoiceCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("finance.manage")),
    db: Session = Depends(get_db_session),
) -> InvoiceResponse:
    return FinanceService(db).create_invoice(payload, actor=actor)


@router.get("/invoices/{invoice_id}", response_model=InvoiceResponse)
def get_invoice(
    invoice_id: UUID,
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> InvoiceResponse:
    return FinanceService(db).get_invoice(invoice_id)


@router.get("/invoices/{invoice_id}/pdf")
def download_invoice_pdf(
    invoice_id: UUID,
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> Response:
    invoice_number, pdf_bytes = FinanceService(db).get_invoice_pdf(invoice_id)
    safe_name = invoice_number.replace('"', "").replace("/", "-")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}.pdf"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=60",
        },
    )


@router.post("/invoices/{invoice_id}/payments", response_model=InvoiceResponse)
def record_customer_payment(
    invoice_id: UUID,
    payload: CustomerPaymentCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("finance.manage")),
    db: Session = Depends(get_db_session),
) -> InvoiceResponse:
    return FinanceService(db).record_customer_payment(invoice_id, payload, actor)


@router.get("/payouts", response_model=list[FarmerPayoutResponse])
def list_payouts(
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> list[FarmerPayoutResponse]:
    return FinanceService(db).list_payouts()


@router.post("/payouts", response_model=FarmerPayoutResponse, status_code=status.HTTP_201_CREATED)
def create_payout(
    payload: FarmerPayoutCreateRequest,
    actor: AuthenticatedActor = Depends(require_permissions("finance.manage")),
    db: Session = Depends(get_db_session),
) -> FarmerPayoutResponse:
    return FinanceService(db).create_payout(payload, actor=actor)


@router.post("/payouts/{payout_id}/approve", response_model=FarmerPayoutResponse)
def approve_payout(
    payout_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("payments.approve")),
    db: Session = Depends(get_db_session),
) -> FarmerPayoutResponse:
    return FinanceService(db).approve_payout(payout_id, actor)


@router.post("/payouts/{payout_id}/mark-paid", response_model=FarmerPayoutResponse)
def mark_payout_paid(
    payout_id: UUID,
    payload: FarmerPayoutMarkPaidRequest,
    actor: AuthenticatedActor = Depends(require_permissions("payments.approve")),
    db: Session = Depends(get_db_session),
) -> FarmerPayoutResponse:
    return FinanceService(db).mark_payout_paid(payout_id, payload, actor)


@router.get("/farmers/{farmer_id}/ledger", response_model=FarmerLedgerResponse)
def get_farmer_ledger(
    farmer_id: UUID,
    _: AuthenticatedActor = Depends(_require_internal_finance_read),
    db: Session = Depends(get_db_session),
) -> FarmerLedgerResponse:
    return FinanceService(db).get_farmer_ledger(farmer_id)
