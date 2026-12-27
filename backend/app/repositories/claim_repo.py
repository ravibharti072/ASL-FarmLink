"""Repository layer for quality claims and GST credit notes."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.claim import CreditNote, QualityClaim
from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.finance import FarmerLedgerEntry, Invoice
from app.models.product import Product
from app.utils.codes import next_prefixed_code


class ClaimRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def next_claim_number(self) -> str:
        return next_prefixed_code(
            self.db,
            seq_name="seq_claim_number",
            prefix="CLM",
            model_cls=QualityClaim,
            column_name="claim_number",
        )

    def next_credit_note_number(self) -> str:
        return next_prefixed_code(
            self.db,
            seq_name="seq_credit_note_number",
            prefix="CN",
            model_cls=CreditNote,
            column_name="credit_note_number",
        )

    def create_claim(self, claim: QualityClaim) -> QualityClaim:
        self.db.add(claim)
        self.db.flush()
        return claim

    def get_claim(self, claim_id: UUID, *, for_update: bool = False) -> QualityClaim | None:
        stmt = select(QualityClaim).where(QualityClaim.id == claim_id)
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def list_claims(
        self, *, status: str | None = None
    ) -> list[tuple[QualityClaim, Customer, Invoice | None, Product | None, Farmer | None]]:
        stmt = (
            select(QualityClaim, Customer, Invoice, Product, Farmer)
            .join(Customer, Customer.id == QualityClaim.customer_id)
            .outerjoin(Invoice, Invoice.id == QualityClaim.invoice_id)
            .outerjoin(Product, Product.id == QualityClaim.product_id)
            .outerjoin(Farmer, Farmer.id == QualityClaim.farmer_id)
            .order_by(QualityClaim.created_at.desc())
        )
        if status:
            stmt = stmt.where(QualityClaim.status == status)
        return list(self.db.execute(stmt).all())  # type: ignore[return-value]

    def get_invoice_for_update(self, invoice_id: UUID) -> Invoice | None:
        return self.db.scalar(
            select(Invoice).where(Invoice.id == invoice_id).with_for_update()
        )

    def sum_credit_notes_for_invoice(self, invoice_id: UUID) -> Decimal:
        val = self.db.scalar(
            select(func.coalesce(func.sum(CreditNote.total_amount), 0)).where(
                CreditNote.invoice_id == invoice_id
            )
        )
        return Decimal(str(val or 0))

    def create_credit_note(self, cn: CreditNote) -> CreditNote:
        self.db.add(cn)
        self.db.flush()
        return cn

    def list_credit_notes(self) -> list[tuple[CreditNote, Invoice, Customer]]:
        rows = self.db.execute(
            select(CreditNote, Invoice, Customer)
            .join(Invoice, Invoice.id == CreditNote.invoice_id)
            .join(Customer, Customer.id == CreditNote.customer_id)
            .order_by(CreditNote.credit_note_date.desc(), CreditNote.created_at.desc())
        ).all()
        return [(cn, inv, cust) for cn, inv, cust in rows]

    def add_ledger_entry(self, entry: FarmerLedgerEntry) -> FarmerLedgerEntry:
        self.db.add(entry)
        self.db.flush()
        return entry

    def has_farmer_debit_for_claim(self, claim_id: UUID) -> bool:
        existing = self.db.scalar(
            select(FarmerLedgerEntry.id).where(
                FarmerLedgerEntry.reference_type == "quality_claim",
                FarmerLedgerEntry.reference_id == str(claim_id),
            )
        )
        return existing is not None

    def summary_counts(self) -> tuple[int, int, int, Decimal]:
        open_cnt = int(
            self.db.scalar(
                select(func.count(QualityClaim.id)).where(
                    QualityClaim.status.in_(["open", "under_review"])
                )
            )
            or 0
        )
        approved_cnt = int(
            self.db.scalar(
                select(func.count(QualityClaim.id)).where(
                    QualityClaim.status.in_(["approved", "resolved"])
                )
            )
            or 0
        )
        cn_row = self.db.execute(
            select(
                func.count(CreditNote.id),
                func.coalesce(func.sum(CreditNote.total_amount), 0),
            )
        ).one()
        return open_cnt, approved_cnt, int(cn_row[0] or 0), Decimal(str(cn_row[1] or 0))
