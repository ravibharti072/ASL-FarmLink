"""Service layer for business, GST, wastage, and payables/receivables reports."""

from collections import defaultdict
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException
from app.models.finance import LedgerEntryType
from app.models.warehouse import StockMovementType
from app.repositories.reports_repo import ReportsRepository
from app.schemas.reports import (
    CustomerReceivableRow,
    FarmerPayableRow,
    GstHsnSummaryRow,
    GstRegisterResponse,
    GstRegisterRow,
    PayablesReceivablesResponse,
    PnLReportResponse,
    WastageEventRow,
    WastageProductSummary,
    WastageReportResponse,
)
from app.utils.datetime import business_today

ZERO = Decimal("0.00")
ZERO_QTY = Decimal("0.000")
TWO_PLACES = Decimal("0.01")


def _q2(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class ReportsService:
    """Computes live financial, GST, wastage, and aging reports using exact Decimals."""

    def __init__(self, db: Session) -> None:
        self.repo = ReportsRepository(db)

    @staticmethod
    def _validate_range(start_date: date, end_date: date) -> None:
        if end_date < start_date:
            raise AppException(
                message="end_date must be on or after start_date.",
                code="INVALID_DATE_RANGE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    def get_pnl_report(self, start_date: date, end_date: date) -> PnLReportResponse:
        self._validate_range(start_date, end_date)
        order_count, order_revenue = self.repo.get_order_revenue_stats(start_date, end_date)
        po_count, procurement_cost = self.repo.get_procurement_cost_stats(start_date, end_date)
        invoice_count, inv_sub, inv_tax, inv_total = self.repo.get_invoice_totals(
            start_date, end_date
        )
        collections = self.repo.get_collections_total(start_date, end_date)
        payouts_paid = self.repo.get_paid_payouts_total(start_date, end_date)

        margin_amt = _q2(order_revenue - procurement_cost)
        margin_pct = (
            _q2((margin_amt / order_revenue) * Decimal("100")) if order_revenue > 0 else ZERO
        )

        return PnLReportResponse(
            start_date=start_date,
            end_date=end_date,
            order_count=order_count,
            po_count=po_count,
            invoice_count=invoice_count,
            order_revenue=_q2(order_revenue),
            invoiced_subtotal=_q2(inv_sub),
            invoiced_tax=_q2(inv_tax),
            invoiced_total=_q2(inv_total),
            procurement_cost=_q2(procurement_cost),
            gross_margin_amount=margin_amt,
            gross_margin_percent=margin_pct,
            collections_received=_q2(collections),
            farmer_payouts_paid=_q2(payouts_paid),
        )

    def get_wastage_report(self, start_date: date, end_date: date) -> WastageReportResponse:
        self._validate_range(start_date, end_date)
        rows = self.repo.list_wastage_movements(start_date, end_date)

        grouped: dict[tuple[UUID, str, str, str], dict[str, object]] = {}
        events: list[WastageEventRow] = []

        for mv, prod in rows:
            key = (prod.id, prod.product_code, prod.name, mv.unit)
            if key not in grouped:
                grouped[key] = {
                    "wastage": ZERO_QTY,
                    "qc_reject": ZERO_QTY,
                    "count": 0,
                }
            bucket = grouped[key]
            if mv.movement_type == StockMovementType.WASTAGE.value:
                bucket["wastage"] = bucket["wastage"] + mv.quantity  # type: ignore[operator]
            else:
                bucket["qc_reject"] = bucket["qc_reject"] + mv.quantity  # type: ignore[operator]
            bucket["count"] = int(bucket["count"]) + 1  # type: ignore[arg-type]

            events.append(
                WastageEventRow(
                    id=mv.id,
                    created_at=mv.created_at,
                    product_code=prod.product_code,
                    product_name=prod.name,
                    movement_type=mv.movement_type,
                    quantity=mv.quantity,
                    unit=mv.unit,
                    reason=mv.reason,
                )
            )

        by_product = [
            WastageProductSummary(
                product_id=pid,
                product_code=pcode,
                product_name=pname,
                unit=unit,
                wastage_quantity=vals["wastage"],  # type: ignore[arg-type]
                qc_reject_quantity=vals["qc_reject"],  # type: ignore[arg-type]
                total_loss_quantity=vals["wastage"] + vals["qc_reject"],  # type: ignore[operator]
                event_count=int(vals["count"]),  # type: ignore[arg-type]
            )
            for (pid, pcode, pname, unit), vals in sorted(
                grouped.items(), key=lambda kv: kv[0][1]
            )
        ]

        return WastageReportResponse(
            start_date=start_date,
            end_date=end_date,
            total_events=len(events),
            by_product=by_product,
            events=events,
        )

    def get_gst_register(self, start_date: date, end_date: date) -> GstRegisterResponse:
        self._validate_range(start_date, end_date)
        rows = self.repo.list_invoices_with_details(start_date, end_date)

        subtotal_total = ZERO
        cgst_total = ZERO
        sgst_total = ZERO
        igst_total = ZERO
        tax_total = ZERO
        invoice_total = ZERO

        invoice_rows: list[GstRegisterRow] = []
        hsn_buckets: dict[tuple[str, Decimal], dict[str, Decimal]] = defaultdict(
            lambda: {
                "qty": ZERO_QTY,
                "taxable": ZERO,
                "tax": ZERO,
                "total": ZERO,
            }
        )

        for inv, cust in rows:
            subtotal_total += inv.subtotal
            cgst_total += inv.cgst_amount
            sgst_total += inv.sgst_amount
            igst_total += inv.igst_amount
            tax_total += inv.total_tax
            invoice_total += inv.total_amount

            hsn_set: set[str] = set()
            for item in inv.items:
                code = (item.hsn_code or "UNSPECIFIED").strip() or "UNSPECIFIED"
                hsn_set.add(code)
                bucket = hsn_buckets[(code, item.tax_rate_percent)]
                bucket["qty"] += item.quantity
                bucket["taxable"] += item.taxable_amount
                bucket["tax"] += item.tax_amount
                bucket["total"] += item.line_total

            invoice_rows.append(
                GstRegisterRow(
                    invoice_id=inv.id,
                    invoice_number=inv.invoice_number,
                    invoice_date=inv.invoice_date,
                    customer_code=cust.customer_code,
                    customer_name=cust.business_name,
                    customer_gstin=inv.customer_gstin or cust.gstin,
                    gst_type=inv.gst_type,
                    hsn_codes=", ".join(sorted(hsn_set)) if hsn_set else "—",
                    subtotal=_q2(inv.subtotal),
                    cgst_amount=_q2(inv.cgst_amount),
                    sgst_amount=_q2(inv.sgst_amount),
                    igst_amount=_q2(inv.igst_amount),
                    total_tax=_q2(inv.total_tax),
                    total_amount=_q2(inv.total_amount),
                    amount_paid=_q2(inv.amount_paid),
                    balance_due=_q2(inv.total_amount - inv.amount_paid),
                    status=inv.status,
                )
            )

        hsn_summary = [
            GstHsnSummaryRow(
                hsn_code=hsn,
                tax_rate_percent=_q2(rate),
                total_quantity=vals["qty"],
                taxable_amount=_q2(vals["taxable"]),
                tax_amount=_q2(vals["tax"]),
                line_total=_q2(vals["total"]),
            )
            for (hsn, rate), vals in sorted(
                hsn_buckets.items(), key=lambda kv: (kv[0][0], kv[0][1])
            )
        ]

        return GstRegisterResponse(
            start_date=start_date,
            end_date=end_date,
            invoice_count=len(invoice_rows),
            subtotal_total=_q2(subtotal_total),
            cgst_total=_q2(cgst_total),
            sgst_total=_q2(sgst_total),
            igst_total=_q2(igst_total),
            tax_total=_q2(tax_total),
            invoice_total=_q2(invoice_total),
            invoices=invoice_rows,
            hsn_summary=hsn_summary,
        )

    def get_payables_receivables(self) -> PayablesReceivablesResponse:
        today = business_today()
        unpaid = self.repo.list_unpaid_invoices()

        cust_buckets: dict[UUID, dict[str, object]] = {}
        total_receivables = ZERO
        overdue_receivables = ZERO

        for inv, cust in unpaid:
            balance = inv.total_amount - inv.amount_paid
            if balance <= 0:
                continue
            ref_date = inv.due_date or inv.invoice_date
            days_overdue = (today - ref_date).days
            total_receivables += balance
            if days_overdue > 0:
                overdue_receivables += balance

            if cust.id not in cust_buckets:
                cust_buckets[cust.id] = {
                    "code": cust.customer_code,
                    "name": cust.business_name,
                    "limit": cust.credit_limit or ZERO,
                    "count": 0,
                    "current": ZERO,
                    "d1_30": ZERO,
                    "d31_60": ZERO,
                    "d60": ZERO,
                    "total": ZERO,
                }
            b = cust_buckets[cust.id]
            b["count"] = int(b["count"]) + 1  # type: ignore[arg-type]
            b["total"] = b["total"] + balance  # type: ignore[operator]
            if days_overdue <= 0:
                b["current"] = b["current"] + balance  # type: ignore[operator]
            elif days_overdue <= 30:
                b["d1_30"] = b["d1_30"] + balance  # type: ignore[operator]
            elif days_overdue <= 60:
                b["d31_60"] = b["d31_60"] + balance  # type: ignore[operator]
            else:
                b["d60"] = b["d60"] + balance  # type: ignore[operator]

        receivables = [
            CustomerReceivableRow(
                customer_id=cid,
                customer_code=str(b["code"]),
                customer_name=str(b["name"]),
                credit_limit=_q2(b["limit"]),  # type: ignore[arg-type]
                unpaid_invoices=int(b["count"]),  # type: ignore[arg-type]
                current_amount=_q2(b["current"]),  # type: ignore[arg-type]
                days_1_30=_q2(b["d1_30"]),  # type: ignore[arg-type]
                days_31_60=_q2(b["d31_60"]),  # type: ignore[arg-type]
                days_60_plus=_q2(b["d60"]),  # type: ignore[arg-type]
                total_balance_due=_q2(b["total"]),  # type: ignore[arg-type]
            )
            for cid, b in sorted(
                cust_buckets.items(),
                key=lambda kv: kv[1]["total"],  # type: ignore[arg-type, return-value]
                reverse=True,
            )
        ]

        # Farmer payables from immutable ledger
        credit_types = {
            LedgerEntryType.CREDIT_PURCHASE.value,
            LedgerEntryType.CREDIT_ADJUSTMENT.value,
        }
        farmer_buckets: dict[UUID, dict[str, object]] = {}
        for entry, farmer in self.repo.list_farmer_ledger_with_farmers():
            if farmer.id not in farmer_buckets:
                farmer_buckets[farmer.id] = {
                    "code": farmer.farmer_code,
                    "name": farmer.full_name,
                    "credited": ZERO,
                    "paid": ZERO,
                }
            fb = farmer_buckets[farmer.id]
            if entry.entry_type in credit_types:
                fb["credited"] = fb["credited"] + entry.amount  # type: ignore[operator]
            else:
                fb["paid"] = fb["paid"] + entry.amount  # type: ignore[operator]

        payables: list[FarmerPayableRow] = []
        total_payables = ZERO
        for fid, fb in farmer_buckets.items():
            credited: Decimal = fb["credited"]  # type: ignore[assignment]
            paid: Decimal = fb["paid"]  # type: ignore[assignment]
            net = credited - paid
            if net > 0:
                total_payables += net
            payables.append(
                FarmerPayableRow(
                    farmer_id=fid,
                    farmer_code=str(fb["code"]),
                    farmer_name=str(fb["name"]),
                    total_credited=_q2(credited),
                    total_paid=_q2(paid),
                    net_payable=_q2(net),
                )
            )
        payables.sort(key=lambda r: r.net_payable, reverse=True)

        return PayablesReceivablesResponse(
            as_of_date=today,
            total_receivables=_q2(total_receivables),
            overdue_receivables=_q2(overdue_receivables),
            total_farmer_payables=_q2(total_payables),
            receivables=receivables,
            payables=payables,
        )
