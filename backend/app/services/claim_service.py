"""Service layer for quality claims, returns, and GST credit notes."""

from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, NotFoundException
from app.models.claim import ClaimStatus, CreditNote, QualityClaim
from app.models.finance import (
    FarmerLedgerEntry,
    GstType,
    InvoiceStatus,
    LedgerEntryType,
)
from app.repositories.claim_repo import ClaimRepository
from app.repositories.customer_repo import CustomerRepository
from app.repositories.farmer_repo import FarmerRepository
from app.schemas.claim import (
    ClaimCreateRequest,
    ClaimResolveRequest,
    ClaimResponse,
    ClaimsSummaryResponse,
    CreditNoteCreateRequest,
    CreditNoteResponse,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.utils.datetime import business_today, utc_now

ZERO = Decimal("0.00")
TWO_PLACES = Decimal("0.01")


def _q2(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class ClaimService:
    """Handles claims/returns lifecycle and immutable GST credit note issuance."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = ClaimRepository(db)
        self.audit = AuditService(db)

    def get_summary(self) -> ClaimsSummaryResponse:
        open_c, approved_c, cn_cnt, cn_total = self.repo.summary_counts()
        return ClaimsSummaryResponse(
            open_claims=open_c,
            approved_claims=approved_c,
            credit_note_count=cn_cnt,
            total_credited_amount=_q2(cn_total),
        )

    def list_claims(self, status_filter: str | None = None) -> list[ClaimResponse]:
        rows = self.repo.list_claims(status=status_filter)
        return [
            ClaimResponse(
                id=claim.id,
                claim_number=claim.claim_number,
                customer_id=claim.customer_id,
                customer_name=cust.business_name,
                order_id=claim.order_id,
                invoice_id=claim.invoice_id,
                invoice_number=inv.invoice_number if inv else None,
                product_id=claim.product_id,
                product_name=prod.name if prod else None,
                farmer_id=claim.farmer_id,
                farmer_name=farmer.full_name if farmer else None,
                claim_type=claim.claim_type,
                status=claim.status,
                claimed_quantity=claim.claimed_quantity,
                unit=claim.unit,
                claimed_amount=_q2(claim.claimed_amount),
                approved_amount=_q2(claim.approved_amount),
                description=claim.description,
                resolution_notes=claim.resolution_notes,
                resolved_at=claim.resolved_at,
                created_at=claim.created_at,
            )
            for claim, cust, inv, prod, farmer in rows
        ]

    def create_claim(self, payload: ClaimCreateRequest, actor: AuthenticatedActor) -> ClaimResponse:
        customer = CustomerRepository(self.db).get_by_id(payload.customer_id)
        if customer is None:
            raise NotFoundException(message="Customer not found.")
        if payload.farmer_id is not None and FarmerRepository(self.db).get_by_id(
            payload.farmer_id
        ) is None:
            raise NotFoundException(message="Farmer not found.")

        claim = QualityClaim(
            claim_number=self.repo.next_claim_number(),
            customer_id=payload.customer_id,
            order_id=payload.order_id,
            invoice_id=payload.invoice_id,
            product_id=payload.product_id,
            farmer_id=payload.farmer_id,
            claim_type=payload.claim_type.value,
            status=ClaimStatus.OPEN.value,
            claimed_quantity=payload.claimed_quantity,
            unit=payload.unit.strip() if payload.unit else None,
            claimed_amount=_q2(payload.claimed_amount),
            approved_amount=ZERO,
            description=payload.description.strip(),
            created_by_user_id=actor.user.id,
        )
        self.repo.create_claim(claim)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="quality_claim",
            target_entity_id=claim.id,
            action="claim.created",
            details={
                "claim_number": claim.claim_number,
                "claim_type": claim.claim_type,
                "claimed_amount": str(claim.claimed_amount),
            },
        )
        self.db.commit()
        self.db.refresh(claim)
        return next(c for c in self.list_claims() if c.id == claim.id)

    def resolve_claim(
        self,
        claim_id: UUID,
        payload: ClaimResolveRequest,
        actor: AuthenticatedActor,
    ) -> ClaimResponse:
        claim = self.repo.get_claim(claim_id, for_update=True)
        if claim is None:
            raise NotFoundException(message="Quality claim not found.")

        claim.status = payload.status.value
        claim.approved_amount = _q2(payload.approved_amount)
        if payload.resolution_notes is not None:
            claim.resolution_notes = payload.resolution_notes.strip() or None
        if payload.status in (
            ClaimStatus.APPROVED,
            ClaimStatus.REJECTED,
            ClaimStatus.RESOLVED,
        ):
            claim.resolved_by_user_id = actor.user.id
            claim.resolved_at = utc_now()

        # Optional idempotent farmer ledger debit when farmer-fault claim is approved/resolved
        if (
            payload.deduct_from_farmer_ledger
            and claim.farmer_id is not None
            and claim.approved_amount > 0
            and payload.status in (ClaimStatus.APPROVED, ClaimStatus.RESOLVED)
            and not self.repo.has_farmer_debit_for_claim(claim.id)
        ):
            self.repo.add_ledger_entry(
                FarmerLedgerEntry(
                    farmer_id=claim.farmer_id,
                    entry_type=LedgerEntryType.DEBIT_ADJUSTMENT.value,
                    amount=claim.approved_amount,
                    reference_type="quality_claim",
                    reference_id=str(claim.id),
                    description=f"Quality claim deduction ({claim.claim_number})",
                )
            )

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="quality_claim",
            target_entity_id=claim.id,
            action="claim.updated",
            details={
                "claim_number": claim.claim_number,
                "status": claim.status,
                "approved_amount": str(claim.approved_amount),
                "farmer_deducted": bool(payload.deduct_from_farmer_ledger),
            },
        )
        self.db.commit()
        return next(c for c in self.list_claims() if c.id == claim.id)

    def list_credit_notes(self) -> list[CreditNoteResponse]:
        return [
            CreditNoteResponse(
                id=cn.id,
                credit_note_number=cn.credit_note_number,
                invoice_id=cn.invoice_id,
                invoice_number=inv.invoice_number,
                customer_id=cn.customer_id,
                customer_name=cust.business_name,
                claim_id=cn.claim_id,
                credit_note_date=cn.credit_note_date,
                gst_type=cn.gst_type,
                taxable_amount=_q2(cn.taxable_amount),
                tax_rate_percent=cn.tax_rate_percent,
                cgst_amount=_q2(cn.cgst_amount),
                sgst_amount=_q2(cn.sgst_amount),
                igst_amount=_q2(cn.igst_amount),
                total_tax=_q2(cn.total_tax),
                total_amount=_q2(cn.total_amount),
                reason=cn.reason,
                created_at=cn.created_at,
            )
            for cn, inv, cust in self.repo.list_credit_notes()
        ]

    def issue_credit_note(
        self,
        payload: CreditNoteCreateRequest,
        actor: AuthenticatedActor,
    ) -> CreditNoteResponse:
        inv = self.repo.get_invoice_for_update(payload.invoice_id)
        if inv is None:
            raise NotFoundException(message="Invoice not found.")
        if inv.status == InvoiceStatus.CANCELLED.value:
            raise AppException(
                message="Cannot issue a credit note against a cancelled invoice.",
                code="INVOICE_CANCELLED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        taxable = _q2(payload.taxable_amount)
        rate = payload.tax_rate_percent
        if inv.gst_type == GstType.EXEMPT.value or rate == 0:
            cgst = ZERO
            sgst = ZERO
            igst = ZERO
            total_tax = ZERO
        elif inv.gst_type == GstType.INTER_STATE.value:
            igst = _q2((taxable * rate) / Decimal("100"))
            cgst = ZERO
            sgst = ZERO
            total_tax = igst
        else:
            total_tax = _q2((taxable * rate) / Decimal("100"))
            cgst = _q2(total_tax / Decimal("2"))
            sgst = total_tax - cgst
            igst = ZERO

        total_amount = _q2(taxable + total_tax)
        already_credited = self.repo.sum_credit_notes_for_invoice(inv.id)
        if already_credited + total_amount > inv.total_amount:
            remaining = _q2(inv.total_amount - already_credited)
            raise AppException(
                message=(
                    f"Credit note total (₹{total_amount}) exceeds remaining creditable balance "
                    f"(₹{remaining}) on invoice {inv.invoice_number}."
                ),
                code="CREDIT_NOTE_EXCEEDS_INVOICE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        cn = CreditNote(
            credit_note_number=self.repo.next_credit_note_number(),
            invoice_id=inv.id,
            customer_id=inv.customer_id,
            claim_id=payload.claim_id,
            credit_note_date=payload.credit_note_date or business_today(),
            gst_type=inv.gst_type,
            taxable_amount=taxable,
            tax_rate_percent=rate,
            cgst_amount=cgst,
            sgst_amount=sgst,
            igst_amount=igst,
            total_tax=total_tax,
            total_amount=total_amount,
            reason=payload.reason.strip(),
            issued_by_user_id=actor.user.id,
        )
        self.repo.create_credit_note(cn)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="credit_note",
            target_entity_id=cn.id,
            action="credit_note.issued",
            details={
                "credit_note_number": cn.credit_note_number,
                "invoice_number": inv.invoice_number,
                "total_amount": str(cn.total_amount),
            },
        )
        self.db.commit()
        return next(x for x in self.list_credit_notes() if x.id == cn.id)
