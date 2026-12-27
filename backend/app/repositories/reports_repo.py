"""Repository layer for read-only business, GST, wastage, and ledger reports."""

from datetime import UTC, date, datetime, time
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.finance import (
    CustomerPayment,
    FarmerLedgerEntry,
    FarmerPayout,
    Invoice,
    InvoiceStatus,
    PayoutStatus,
)
from app.models.order import Order, OrderStatus
from app.models.procurement import PurchaseOrder, PurchaseOrderStatus
from app.models.product import Product
from app.models.warehouse import StockMovement, StockMovementType


class ReportsRepository:
    """SQLAlchemy 2.x aggregation queries using exact Decimal precision."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_order_revenue_stats(self, start_date: date, end_date: date) -> tuple[int, Decimal]:
        row = self.db.execute(
            select(
                func.count(Order.id),
                func.coalesce(func.sum(Order.total_amount), 0),
            ).where(
                Order.deleted_at.is_(None),
                Order.status != OrderStatus.CANCELLED.value,
                Order.requested_delivery_date >= start_date,
                Order.requested_delivery_date <= end_date,
            )
        ).one()
        return int(row[0] or 0), Decimal(str(row[1] or 0))

    def get_procurement_cost_stats(self, start_date: date, end_date: date) -> tuple[int, Decimal]:
        row = self.db.execute(
            select(
                func.count(PurchaseOrder.id),
                func.coalesce(func.sum(PurchaseOrder.total_amount), 0),
            ).where(
                PurchaseOrder.deleted_at.is_(None),
                PurchaseOrder.status.notin_(
                    [PurchaseOrderStatus.CANCELLED.value, PurchaseOrderStatus.DRAFT.value]
                ),
                PurchaseOrder.demand_date >= start_date,
                PurchaseOrder.demand_date <= end_date,
            )
        ).one()
        return int(row[0] or 0), Decimal(str(row[1] or 0))

    def get_invoice_totals(
        self, start_date: date, end_date: date
    ) -> tuple[int, Decimal, Decimal, Decimal]:
        row = self.db.execute(
            select(
                func.count(Invoice.id),
                func.coalesce(func.sum(Invoice.subtotal), 0),
                func.coalesce(func.sum(Invoice.total_tax), 0),
                func.coalesce(func.sum(Invoice.total_amount), 0),
            ).where(
                Invoice.status != InvoiceStatus.CANCELLED.value,
                Invoice.invoice_date >= start_date,
                Invoice.invoice_date <= end_date,
            )
        ).one()
        return (
            int(row[0] or 0),
            Decimal(str(row[1] or 0)),
            Decimal(str(row[2] or 0)),
            Decimal(str(row[3] or 0)),
        )

    def get_collections_total(self, start_date: date, end_date: date) -> Decimal:
        val = self.db.scalar(
            select(func.coalesce(func.sum(CustomerPayment.amount), 0)).where(
                CustomerPayment.payment_date >= start_date,
                CustomerPayment.payment_date <= end_date,
            )
        )
        return Decimal(str(val or 0))

    def get_paid_payouts_total(self, start_date: date, end_date: date) -> Decimal:
        val = self.db.scalar(
            select(func.coalesce(func.sum(FarmerPayout.amount), 0)).where(
                FarmerPayout.status == PayoutStatus.PAID.value,
                FarmerPayout.payout_date >= start_date,
                FarmerPayout.payout_date <= end_date,
            )
        )
        return Decimal(str(val or 0))

    def list_wastage_movements(
        self, start_date: date, end_date: date
    ) -> list[tuple[StockMovement, Product]]:
        start_dt = datetime.combine(start_date, time.min, tzinfo=UTC)
        end_dt = datetime.combine(end_date, time.max, tzinfo=UTC)
        rows = self.db.execute(
            select(StockMovement, Product)
            .join(Product, Product.id == StockMovement.product_id)
            .where(
                StockMovement.movement_type.in_(
                    [StockMovementType.WASTAGE.value, StockMovementType.QC_REJECT.value]
                ),
                StockMovement.created_at >= start_dt,
                StockMovement.created_at <= end_dt,
            )
            .order_by(StockMovement.created_at.desc())
        ).all()
        return [(mv, prod) for mv, prod in rows]

    def list_invoices_with_details(
        self, start_date: date, end_date: date
    ) -> list[tuple[Invoice, Customer]]:
        rows = self.db.execute(
            select(Invoice, Customer)
            .join(Customer, Customer.id == Invoice.customer_id)
            .options(selectinload(Invoice.items))
            .where(
                Invoice.status != InvoiceStatus.CANCELLED.value,
                Invoice.invoice_date >= start_date,
                Invoice.invoice_date <= end_date,
            )
            .order_by(Invoice.invoice_date.desc(), Invoice.invoice_number.desc())
        ).all()
        return [(inv, cust) for inv, cust in rows]

    def list_unpaid_invoices(self) -> list[tuple[Invoice, Customer]]:
        rows = self.db.execute(
            select(Invoice, Customer)
            .join(Customer, Customer.id == Invoice.customer_id)
            .where(
                Invoice.status.in_(
                    [InvoiceStatus.ISSUED.value, InvoiceStatus.PARTIALLY_PAID.value]
                ),
                Invoice.total_amount > Invoice.amount_paid,
            )
            .order_by(Invoice.invoice_date.asc())
        ).all()
        return [(inv, cust) for inv, cust in rows]

    def list_farmer_ledger_with_farmers(self) -> list[tuple[FarmerLedgerEntry, Farmer]]:
        rows = self.db.execute(
            select(FarmerLedgerEntry, Farmer)
            .join(Farmer, Farmer.id == FarmerLedgerEntry.farmer_id)
            .order_by(Farmer.farmer_code.asc())
        ).all()
        return [(entry, farmer) for entry, farmer in rows]
