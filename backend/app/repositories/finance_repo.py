"""Repository layer for invoicing, payments, farmer payouts, and ledger."""

from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.security import escape_like
from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.finance import (
    CustomerPayment,
    FarmerLedgerEntry,
    FarmerPayout,
    Invoice,
)


class FinanceRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def next_invoice_number(self) -> str:
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_invoice_number",
            prefix="INV",
            model_cls=Invoice,
            column_name="invoice_number",
        )

    def next_payout_number(self) -> str:
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_payout_number",
            prefix="PAY",
            model_cls=FarmerPayout,
            column_name="payout_number",
        )

    def create_invoice(self, invoice: Invoice) -> Invoice:
        self.db.add(invoice)
        self.db.flush()
        return invoice

    def get_invoice(
        self, invoice_id: UUID, *, for_update: bool = False
    ) -> tuple[Invoice, Customer] | None:
        stmt = (
            select(Invoice, Customer)
            .join(Customer, Customer.id == Invoice.customer_id)
            .options(selectinload(Invoice.items), selectinload(Invoice.payments))
            .where(Invoice.id == invoice_id)
        )
        if for_update:
            stmt = stmt.with_for_update()
        row = self.db.execute(stmt).first()
        return (row[0], row[1]) if row else None

    def list_invoices(self) -> list[tuple[Invoice, Customer]]:
        stmt = (
            select(Invoice, Customer)
            .join(Customer, Customer.id == Invoice.customer_id)
            .options(selectinload(Invoice.items), selectinload(Invoice.payments))
            .order_by(Invoice.invoice_date.desc(), Invoice.created_at.desc())
        )
        return list(self.db.execute(stmt).all())

    def create_payment(self, payment: CustomerPayment) -> CustomerPayment:
        self.db.add(payment)
        self.db.flush()
        return payment

    def create_payout(self, payout: FarmerPayout) -> FarmerPayout:
        self.db.add(payout)
        self.db.flush()
        return payout

    def get_payout(
        self, payout_id: UUID, *, for_update: bool = False
    ) -> tuple[FarmerPayout, Farmer] | None:
        stmt = (
            select(FarmerPayout, Farmer)
            .join(Farmer, Farmer.id == FarmerPayout.farmer_id)
            .where(FarmerPayout.id == payout_id)
        )
        if for_update:
            stmt = stmt.with_for_update()
        row = self.db.execute(stmt).first()
        return (row[0], row[1]) if row else None

    def list_payouts(self) -> list[tuple[FarmerPayout, Farmer]]:
        stmt = (
            select(FarmerPayout, Farmer)
            .join(Farmer, Farmer.id == FarmerPayout.farmer_id)
            .order_by(FarmerPayout.payout_date.desc(), FarmerPayout.created_at.desc())
        )
        return list(self.db.execute(stmt).all())

    def create_ledger_entry(self, entry: FarmerLedgerEntry) -> FarmerLedgerEntry:
        self.db.add(entry)
        self.db.flush()
        return entry

    def list_farmer_ledger(self, farmer_id: UUID) -> list[FarmerLedgerEntry]:
        return list(
            self.db.scalars(
                select(FarmerLedgerEntry)
                .where(FarmerLedgerEntry.farmer_id == farmer_id)
                .order_by(FarmerLedgerEntry.created_at.desc())
            ).all()
        )

    def list_customer_options(
        self, *, search: str | None = None, limit: int = 200
    ) -> list[Customer]:
        stmt = select(Customer).where(Customer.deleted_at.is_(None))
        if search and search.strip():
            pat = f"%{escape_like(search.strip())}%"
            stmt = stmt.where(
                or_(
                    Customer.business_name.ilike(pat, escape="\\"),
                    Customer.customer_code.ilike(pat, escape="\\"),
                    Customer.mobile_number.ilike(pat, escape="\\"),
                )
            )
        return list(self.db.scalars(stmt.order_by(Customer.business_name.asc()).limit(limit)).all())

    def list_farmer_options(
        self, *, search: str | None = None, limit: int = 200
    ) -> list[Farmer]:
        stmt = select(Farmer).where(Farmer.deleted_at.is_(None))
        if search and search.strip():
            pat = f"%{escape_like(search.strip())}%"
            stmt = stmt.where(
                or_(
                    Farmer.full_name.ilike(pat, escape="\\"),
                    Farmer.farmer_code.ilike(pat, escape="\\"),
                    Farmer.mobile_number.ilike(pat, escape="\\"),
                )
            )
        return list(self.db.scalars(stmt.order_by(Farmer.full_name.asc()).limit(limit)).all())
