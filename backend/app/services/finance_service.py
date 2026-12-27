"""Business logic for GST invoicing, customer payments, farmer payouts, and ledger."""

from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ForbiddenException, NotFoundException
from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.finance import (
    CustomerPayment,
    FarmerLedgerEntry,
    FarmerPayout,
    GstType,
    Invoice,
    InvoiceItem,
    InvoiceStatus,
    LedgerEntryType,
    PayoutStatus,
)
from app.models.order import Order, OrderStatus, PaymentStatus
from app.models.procurement import PurchaseOrder, PurchaseOrderStatus
from app.models.product import Product
from app.repositories.finance_repo import FinanceRepository
from app.schemas.finance import (
    CustomerPaymentCreateRequest,
    CustomerPaymentResponse,
    FarmerLedgerEntryResponse,
    FarmerLedgerResponse,
    FarmerPayoutCreateRequest,
    FarmerPayoutMarkPaidRequest,
    FarmerPayoutResponse,
    FinanceSummaryResponse,
    InvoiceCreateRequest,
    InvoiceItemResponse,
    InvoiceResponse,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.utils.datetime import utc_now

_TWO_DP = Decimal("0.01")


def _q2(value: Decimal) -> Decimal:
    return value.quantize(_TWO_DP, rounding=ROUND_HALF_UP)


def _to_invoice_response(inv: Invoice, customer: Customer) -> InvoiceResponse:
    return InvoiceResponse(
        id=inv.id,
        invoice_number=inv.invoice_number,
        order_id=inv.order_id,
        customer_id=inv.customer_id,
        customer_name=customer.business_name,
        invoice_date=inv.invoice_date,
        due_date=inv.due_date,
        status=inv.status,
        gst_type=inv.gst_type,
        customer_gstin=inv.customer_gstin,
        subtotal=inv.subtotal,
        cgst_amount=inv.cgst_amount,
        sgst_amount=inv.sgst_amount,
        igst_amount=inv.igst_amount,
        total_tax=inv.total_tax,
        total_amount=inv.total_amount,
        amount_paid=inv.amount_paid,
        balance_due=max(Decimal("0.00"), inv.total_amount - inv.amount_paid),
        notes=inv.notes,
        items=[
            InvoiceItemResponse(
                id=i.id,
                product_id=i.product_id,
                description=i.description,
                hsn_code=i.hsn_code,
                quantity=i.quantity,
                unit=i.unit,
                unit_price=i.unit_price,
                tax_rate_percent=i.tax_rate_percent,
                taxable_amount=i.taxable_amount,
                tax_amount=i.tax_amount,
                line_total=i.line_total,
            )
            for i in inv.items
        ],
        payments=[
            CustomerPaymentResponse(
                id=p.id,
                invoice_id=p.invoice_id,
                customer_id=p.customer_id,
                payment_date=p.payment_date,
                amount=p.amount,
                payment_method=p.payment_method,
                reference_number=p.reference_number,
                notes=p.notes,
                created_at=p.created_at,
            )
            for p in inv.payments
        ],
        created_at=inv.created_at,
    )


def _to_payout_response(payout: FarmerPayout, farmer: Farmer) -> FarmerPayoutResponse:
    return FarmerPayoutResponse(
        id=payout.id,
        payout_number=payout.payout_number,
        farmer_id=payout.farmer_id,
        farmer_name=farmer.full_name,
        farmer_code=farmer.farmer_code,
        purchase_order_id=payout.purchase_order_id,
        payout_date=payout.payout_date,
        amount=payout.amount,
        payment_method=payout.payment_method,
        status=payout.status,
        reference_number=payout.reference_number,
        notes=payout.notes,
        paid_at=payout.paid_at,
        created_at=payout.created_at,
    )


class FinanceService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = FinanceRepository(db)
        self.audit = AuditService(db)

    def get_summary(self) -> FinanceSummaryResponse:
        invoices = self.repo.list_invoices()
        active_invoices = [
            inv for inv, _ in invoices if inv.status != InvoiceStatus.CANCELLED.value
        ]
        total_invoiced = sum((i.total_amount for i in active_invoices), Decimal("0.00"))
        total_collected = sum((i.amount_paid for i in active_invoices), Decimal("0.00"))
        open_count = sum(
            1
            for i in active_invoices
            if i.status in {InvoiceStatus.ISSUED.value, InvoiceStatus.PARTIALLY_PAID.value}
        )

        payouts = self.repo.list_payouts()
        paid_payouts = sum(
            (p.amount for p, _ in payouts if p.status == PayoutStatus.PAID.value),
            Decimal("0.00"),
        )
        pending_payouts = sum(
            (
                p.amount
                for p, _ in payouts
                if p.status in {PayoutStatus.DRAFT.value, PayoutStatus.APPROVED.value}
            ),
            Decimal("0.00"),
        )
        return FinanceSummaryResponse(
            total_invoiced=_q2(total_invoiced),
            total_collected=_q2(total_collected),
            total_receivable=_q2(max(Decimal("0.00"), total_invoiced - total_collected)),
            open_invoices_count=open_count,
            total_farmer_payouts_paid=_q2(paid_payouts),
            pending_farmer_payouts_amount=_q2(pending_payouts),
        )

    def list_invoices(self) -> list[InvoiceResponse]:
        return [_to_invoice_response(inv, cust) for inv, cust in self.repo.list_invoices()]

    def list_customer_options(
        self, *, search: str | None = None, limit: int = 200
    ) -> list[dict[str, str]]:
        rows = self.repo.list_customer_options(search=search, limit=limit)
        return [
            {
                "id": str(c.id),
                "business_name": c.business_name,
                "customer_code": c.customer_code,
            }
            for c in rows
        ]

    def list_farmer_options(
        self, *, search: str | None = None, limit: int = 200
    ) -> list[dict[str, str]]:
        rows = self.repo.list_farmer_options(search=search, limit=limit)
        return [
            {
                "id": str(f.id),
                "full_name": f.full_name,
                "farmer_code": f.farmer_code,
            }
            for f in rows
        ]

    def get_invoice(self, invoice_id: UUID) -> InvoiceResponse:
        row = self.repo.get_invoice(invoice_id)
        if row is None:
            raise NotFoundException(message="Invoice not found.")
        return _to_invoice_response(row[0], row[1])

    def create_invoice(
        self, payload: InvoiceCreateRequest, *, actor: AuthenticatedActor | None = None
    ) -> InvoiceResponse:
        customer = self.db.get(Customer, payload.customer_id)
        if customer is None or customer.deleted_at is not None:
            raise NotFoundException(message="Customer not found.")
        if payload.due_date is not None and payload.due_date < payload.invoice_date:
            raise AppException(
                message="Invoice due date cannot be earlier than invoice date.",
                code="INVALID_DUE_DATE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        linked_order_for_invoice: Order | None = None
        if payload.order_id is not None:
            linked_order_for_invoice = self.db.get(Order, payload.order_id)
            if (
                linked_order_for_invoice is None
                or linked_order_for_invoice.deleted_at is not None
                or linked_order_for_invoice.customer_id != payload.customer_id
                or linked_order_for_invoice.status == OrderStatus.CANCELLED.value
            ):
                raise AppException(
                    message=(
                        "Linked order does not exist, is cancelled, "
                        "or belongs to another customer."
                    ),
                    code="INVALID_ORDER",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            existing_inv = self.db.scalar(
                select(Invoice).where(
                    Invoice.order_id == payload.order_id,
                    Invoice.status != InvoiceStatus.CANCELLED.value,
                )
            )
            if existing_inv is not None:
                raise AppException(
                    message=(
                        f"An active invoice ({existing_inv.invoice_number}) "
                        "already exists for this order."
                    ),
                    code="DUPLICATE_INVOICE_FOR_ORDER",
                    status_code=status.HTTP_409_CONFLICT,
                )

        subtotal = Decimal("0.00")
        total_tax = Decimal("0.00")
        items: list[InvoiceItem] = []

        for line in payload.items:
            if line.product_id is not None and self.db.get(Product, line.product_id) is None:
                raise NotFoundException(message="Referenced product not found.")
            taxable = _q2(line.quantity * line.unit_price)
            tax_rate = (
                Decimal("0.0000")
                if payload.gst_type == GstType.EXEMPT.value
                else line.tax_rate_percent
            )
            tax_amt = _q2(taxable * tax_rate / Decimal("100"))
            line_total = _q2(taxable + tax_amt)
            subtotal += taxable
            total_tax += tax_amt
            items.append(
                InvoiceItem(
                    product_id=line.product_id,
                    description=line.description.strip(),
                    hsn_code=line.hsn_code,
                    quantity=line.quantity,
                    unit=line.unit.strip().lower(),
                    unit_price=_q2(line.unit_price),
                    tax_rate_percent=tax_rate,
                    taxable_amount=taxable,
                    tax_amount=tax_amt,
                    line_total=line_total,
                )
            )

        subtotal = _q2(subtotal)
        total_tax = _q2(total_tax)
        if linked_order_for_invoice is not None and subtotal > _q2(
            linked_order_for_invoice.total_amount
        ):
            raise AppException(
                message=(
                    f"Invoice subtotal (₹{subtotal}) exceeds linked order total "
                    f"(₹{_q2(linked_order_for_invoice.total_amount)})."
                ),
                code="INVOICE_EXCEEDS_ORDER_TOTAL",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if payload.gst_type == GstType.INTRA_STATE.value:
            cgst = _q2(total_tax / Decimal("2"))
            sgst = _q2(total_tax - cgst)
            igst = Decimal("0.00")
        elif payload.gst_type == GstType.INTER_STATE.value:
            cgst = Decimal("0.00")
            sgst = Decimal("0.00")
            igst = total_tax
        else:
            cgst = sgst = igst = Decimal("0.00")

        invoice = Invoice(
            invoice_number=self.repo.next_invoice_number(),
            order_id=payload.order_id,
            customer_id=payload.customer_id,
            invoice_date=payload.invoice_date,
            due_date=payload.due_date,
            status=InvoiceStatus.ISSUED.value,
            gst_type=payload.gst_type,
            customer_gstin=payload.customer_gstin,
            subtotal=subtotal,
            cgst_amount=cgst,
            sgst_amount=sgst,
            igst_amount=igst,
            total_tax=total_tax,
            total_amount=_q2(subtotal + total_tax),
            amount_paid=Decimal("0.00"),
            notes=payload.notes,
            items=items,
        )
        self.repo.create_invoice(invoice)
        self.audit.log_action(
            actor_id=actor.user.id if actor else None,
            target_entity_type="invoice",
            target_entity_id=invoice.id,
            action="invoice.created",
            details={
                "invoice_number": invoice.invoice_number,
                "customer_id": str(invoice.customer_id),
                "total_amount": str(invoice.total_amount),
            },
        )
        self.db.commit()
        return self.get_invoice(invoice.id)

    def get_invoice_pdf(self, invoice_id: UUID) -> tuple[str, bytes]:
        """Render an A4 GST Tax Invoice PDF for the specified invoice."""
        from app.models.system import CompanySettings
        from app.utils.invoice_pdf import InvoicePdfData, InvoicePdfLine, build_invoice_pdf

        row = self.repo.get_invoice(invoice_id)
        if row is None:
            raise NotFoundException(message="Invoice not found.")
        inv, customer = row
        company = self.db.scalar(select(CompanySettings))

        pdf_bytes = build_invoice_pdf(
            InvoicePdfData(
                company_name=(
                    company.company_name if company else "Aerostate Lab — ASL FarmLink"
                ),
                company_address=(company.business_address or "") if company else "",
                company_contact=(company.contact_number or "") if company else "",
                company_email=(company.email or "") if company else "",
                invoice_number=inv.invoice_number,
                invoice_date=inv.invoice_date.isoformat(),
                due_date=inv.due_date.isoformat() if inv.due_date else "",
                status=inv.status,
                gst_type=inv.gst_type,
                customer_name=customer.business_name,
                customer_code=customer.customer_code,
                customer_address=customer.delivery_address or "",
                customer_gstin=inv.customer_gstin or customer.gstin or "",
                subtotal=_q2(inv.subtotal),
                cgst_amount=_q2(inv.cgst_amount),
                sgst_amount=_q2(inv.sgst_amount),
                igst_amount=_q2(inv.igst_amount),
                total_tax=_q2(inv.total_tax),
                total_amount=_q2(inv.total_amount),
                amount_paid=_q2(inv.amount_paid),
                balance_due=_q2(max(Decimal("0.00"), inv.total_amount - inv.amount_paid)),
                notes=inv.notes or "",
                lines=[
                    InvoicePdfLine(
                        description=item.description,
                        hsn_code=item.hsn_code or "-",
                        quantity=item.quantity,
                        unit=item.unit,
                        unit_price=_q2(item.unit_price),
                        taxable_amount=_q2(item.taxable_amount),
                        tax_rate_percent=_q2(item.tax_rate_percent),
                        line_total=_q2(item.line_total),
                    )
                    for item in inv.items
                ],
            )
        )
        return inv.invoice_number, pdf_bytes

    def record_customer_payment(
        self,
        invoice_id: UUID,
        payload: CustomerPaymentCreateRequest,
        actor: AuthenticatedActor,
    ) -> InvoiceResponse:
        row = self.repo.get_invoice(invoice_id, for_update=True)
        if row is None:
            raise NotFoundException(message="Invoice not found.")
        invoice, _ = row
        if invoice.status not in {
            InvoiceStatus.ISSUED.value,
            InvoiceStatus.PARTIALLY_PAID.value,
        }:
            raise AppException(
                message=f"Cannot record payment for an invoice in '{invoice.status}' status.",
                code="INVALID_INVOICE_STATUS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        payment_amount = _q2(payload.amount)
        balance_due = _q2(max(Decimal("0.00"), invoice.total_amount - invoice.amount_paid))
        if payment_amount <= Decimal("0.00"):
            raise AppException(
                message="Payment amount must be greater than zero.",
                code="INVALID_PAYMENT_AMOUNT",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if payment_amount > balance_due:
            raise AppException(
                message=f"Payment amount (₹{payment_amount}) exceeds balance due (₹{balance_due}).",
                code="OVERPAYMENT_NOT_ALLOWED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        payment = CustomerPayment(
            invoice_id=invoice.id,
            customer_id=invoice.customer_id,
            payment_date=payload.payment_date,
            amount=payment_amount,
            payment_method=payload.payment_method,
            reference_number=payload.reference_number,
            notes=payload.notes,
            recorded_by_user_id=actor.user.id,
            created_by=str(actor.user.id),
        )
        self.repo.create_payment(payment)
        invoice.amount_paid = _q2(invoice.amount_paid + payment.amount)
        if invoice.amount_paid >= invoice.total_amount:
            invoice.status = InvoiceStatus.PAID.value
        else:
            invoice.status = InvoiceStatus.PARTIALLY_PAID.value

        order_payment_status: str | None = None
        if invoice.order_id is not None:
            linked_order = self.db.scalar(
                select(Order).where(Order.id == invoice.order_id).with_for_update()
            )
            if linked_order is not None and linked_order.deleted_at is None:
                order_payment_status = (
                    PaymentStatus.PAID.value
                    if invoice.status == InvoiceStatus.PAID.value
                    else PaymentStatus.PARTIALLY_PAID.value
                )
                linked_order.payment_status = order_payment_status

        audit_details: dict[str, str] = {
            "invoice_id": str(invoice.id),
            "amount": str(payment.amount),
            "new_status": invoice.status,
        }
        if order_payment_status is not None:
            audit_details["order_payment_status"] = order_payment_status

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="customer_payment",
            target_entity_id=payment.id,
            action="invoice.payment_recorded",
            details=audit_details,
        )
        self.db.commit()
        return self.get_invoice(invoice.id)

    def list_payouts(self) -> list[FarmerPayoutResponse]:
        return [_to_payout_response(p, f) for p, f in self.repo.list_payouts()]

    def create_payout(
        self, payload: FarmerPayoutCreateRequest, *, actor: AuthenticatedActor | None = None
    ) -> FarmerPayoutResponse:
        farmer = self.db.get(Farmer, payload.farmer_id)
        if farmer is None or farmer.deleted_at is not None:
            raise NotFoundException(message="Farmer not found.")
        rounded_amount = _q2(payload.amount)
        if rounded_amount <= Decimal("0.00"):
            raise AppException(
                message="Payout amount must be greater than zero.",
                code="INVALID_PAYOUT_AMOUNT",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if payload.purchase_order_id is not None:
            eligible_po_statuses = {
                PurchaseOrderStatus.CONFIRMED.value,
                PurchaseOrderStatus.PARTIALLY_CONFIRMED.value,
                PurchaseOrderStatus.READY_FOR_COLLECTION.value,
                PurchaseOrderStatus.RECEIVED.value,
            }
            po = self.db.get(PurchaseOrder, payload.purchase_order_id)
            if (
                po is None
                or po.deleted_at is not None
                or po.farmer_id != payload.farmer_id
                or po.status not in eligible_po_statuses
            ):
                raise AppException(
                    message=(
                        "Linked purchase order does not exist, is not confirmed/received, "
                        "or does not belong to this farmer."
                    ),
                    code="INVALID_PURCHASE_ORDER",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            if rounded_amount > _q2(po.total_amount):
                raise AppException(
                    message=(
                        f"Payout amount (₹{rounded_amount}) exceeds purchase order total "
                        f"(₹{_q2(po.total_amount)})."
                    ),
                    code="PAYOUT_EXCEEDS_PO_TOTAL",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            existing_payout = self.db.scalar(
                select(FarmerPayout).where(
                    FarmerPayout.purchase_order_id == payload.purchase_order_id,
                    FarmerPayout.status != PayoutStatus.CANCELLED.value,
                )
            )
            if existing_payout is not None:
                raise AppException(
                    message=(
                        f"An active payout ({existing_payout.payout_number}) "
                        "already exists for this PO."
                    ),
                    code="DUPLICATE_PAYOUT_FOR_PO",
                    status_code=status.HTTP_409_CONFLICT,
                )

        payout = FarmerPayout(
            payout_number=self.repo.next_payout_number(),
            farmer_id=payload.farmer_id,
            purchase_order_id=payload.purchase_order_id,
            payout_date=payload.payout_date,
            amount=rounded_amount,
            payment_method=payload.payment_method,
            status=PayoutStatus.DRAFT.value,
            reference_number=payload.reference_number,
            notes=payload.notes,
            created_by_user_id=actor.user.id if actor else None,
        )
        self.repo.create_payout(payout)
        self.audit.log_action(
            actor_id=actor.user.id if actor else None,
            target_entity_type="farmer_payout",
            target_entity_id=payout.id,
            action="payout.created",
            details={
                "payout_number": payout.payout_number,
                "farmer_id": str(payout.farmer_id),
                "amount": str(payout.amount),
            },
        )
        self.db.commit()
        self.db.refresh(payout)
        return _to_payout_response(payout, farmer)

    def approve_payout(
        self, payout_id: UUID, actor: AuthenticatedActor
    ) -> FarmerPayoutResponse:
        row = self.repo.get_payout(payout_id, for_update=True)
        if row is None:
            raise NotFoundException(message="Farmer payout not found.")
        payout, farmer = row
        if payout.status != PayoutStatus.DRAFT.value:
            raise AppException(
                message="Only draft payouts can be approved.",
                code="INVALID_PAYOUT_STATUS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if (
            not actor.is_super_admin
            and payout.created_by_user_id is not None
            and payout.created_by_user_id == actor.user.id
        ):
            raise ForbiddenException(
                message="Maker-checker violation: you cannot approve a payout you created."
            )
        payout.status = PayoutStatus.APPROVED.value
        payout.approved_by_user_id = actor.user.id
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer_payout",
            target_entity_id=payout.id,
            action="payout.approved",
            details={"payout_number": payout.payout_number, "amount": str(payout.amount)},
        )
        self.db.commit()
        self.db.refresh(payout)
        return _to_payout_response(payout, farmer)

    def mark_payout_paid(
        self,
        payout_id: UUID,
        payload: FarmerPayoutMarkPaidRequest,
        actor: AuthenticatedActor,
    ) -> FarmerPayoutResponse:
        row = self.repo.get_payout(payout_id, for_update=True)
        if row is None:
            raise NotFoundException(message="Farmer payout not found.")
        payout, farmer = row
        if payout.status == PayoutStatus.PAID.value:
            raise AppException(
                message="Payout is already marked as paid.",
                code="ALREADY_PAID",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if payout.status != PayoutStatus.APPROVED.value:
            raise AppException(
                message="Payout must be approved before marking as paid.",
                code="PAYOUT_NOT_APPROVED",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if (
            not actor.is_super_admin
            and payout.created_by_user_id is not None
            and payout.created_by_user_id == actor.user.id
        ):
            raise ForbiddenException(
                message="Maker-checker violation: you cannot settle a payout you created."
            )

        payout.status = PayoutStatus.PAID.value
        payout.paid_at = utc_now()
        payout.paid_by_user_id = actor.user.id
        if payload.reference_number:
            payout.reference_number = payload.reference_number
        if payload.notes:
            payout.notes = payload.notes

        self.repo.create_ledger_entry(
            FarmerLedgerEntry(
                farmer_id=payout.farmer_id,
                entry_type=LedgerEntryType.DEBIT_PAYOUT.value,
                amount=payout.amount,
                reference_type="farmer_payout",
                reference_id=str(payout.id),
                description=f"Payout {payout.payout_number} settled ({payout.payment_method})",
                created_by=str(actor.user.id),
            )
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer_payout",
            target_entity_id=payout.id,
            action="payout.paid",
            details={
                "payout_number": payout.payout_number,
                "farmer_id": str(payout.farmer_id),
                "amount": str(payout.amount),
            },
        )
        self.db.commit()
        self.db.refresh(payout)
        return _to_payout_response(payout, farmer)

    def get_farmer_ledger(self, farmer_id: UUID) -> FarmerLedgerResponse:
        farmer = self.db.get(Farmer, farmer_id)
        if farmer is None:
            raise NotFoundException(message="Farmer not found.")
        entries = self.repo.list_farmer_ledger(farmer_id)
        credits = sum(
            (
                e.amount
                for e in entries
                if e.entry_type
                in {LedgerEntryType.CREDIT_PURCHASE.value, LedgerEntryType.CREDIT_ADJUSTMENT.value}
            ),
            Decimal("0.00"),
        )
        debits = sum(
            (
                e.amount
                for e in entries
                if e.entry_type
                in {LedgerEntryType.DEBIT_PAYOUT.value, LedgerEntryType.DEBIT_ADJUSTMENT.value}
            ),
            Decimal("0.00"),
        )
        return FarmerLedgerResponse(
            farmer_id=farmer.id,
            farmer_name=farmer.full_name,
            total_credits=_q2(credits),
            total_debits=_q2(debits),
            net_balance_payable=_q2(credits - debits),
            entries=[
                FarmerLedgerEntryResponse(
                    id=e.id,
                    farmer_id=e.farmer_id,
                    entry_type=e.entry_type,
                    amount=e.amount,
                    reference_type=e.reference_type,
                    reference_id=e.reference_id,
                    description=e.description,
                    created_at=e.created_at,
                )
                for e in entries
            ],
        )
