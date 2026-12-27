"""Idempotent seed script for demo Daily Demand Planning & Procurement data.

Creates confirmed customer orders, purchase orders, and demand adjustments
for tomorrow (2026-12-26) so `/admin/procurement` displays realistic demand,
shortages, partial/full coverage, and multi-page pagination (16+ products).
"""

from datetime import date, datetime, timezone
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select

from app.core.database import transaction_scope
from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.order import Order, OrderItem, OrderSource, OrderStatus, OrderStatusHistory, PaymentStatus
from app.models.pricing import PriceApprovalStatus
from app.models.procurement import (
    FarmerResponseStatus,
    ProcurementDemandAdjustment,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseOrderStatus,
    PurchaseOrderStatusHistory,
)
from app.models.product import Product, ProductStatus
from app.services.procurement_service import ProcurementService

TARGET_DATE = date(2026, 12, 26)
TWO_PLACES = Decimal("0.01")
THREE_PLACES = Decimal("0.001")


def _q2(val: Decimal) -> Decimal:
    return val.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _q3(val: Decimal) -> Decimal:
    return val.quantize(THREE_PLACES, rounding=ROUND_HALF_UP)


def _get_selling_and_purchase_price(product: Product) -> tuple[Decimal, Decimal]:
    sorted_prices = sorted(
        product.prices,
        key=lambda p: (p.effective_date, p.created_at),
        reverse=True,
    )
    current = next(
        (
            p
            for p in sorted_prices
            if p.is_current and p.approval_status == PriceApprovalStatus.APPROVED.value
        ),
        None,
    )
    if current is not None:
        return _q2(current.customer_selling_price), _q2(current.farmer_purchase_price)
    return Decimal("45.00"), Decimal("30.00")


def seed_procurement_demo(target_date: date = TARGET_DATE, code_prefix: str = "DEMO-P") -> None:
    now = datetime.now(timezone.utc)
    with transaction_scope() as db:
        products = list(
            db.scalars(
                select(Product)
                .where(Product.deleted_at.is_(None), Product.status == ProductStatus.ACTIVE.value)
                .order_by(Product.product_code.asc())
            ).all()
        )
        customers = list(
            db.scalars(
                select(Customer)
                .where(Customer.deleted_at.is_(None))
                .order_by(Customer.customer_code.asc())
            ).all()
        )
        farmers = list(
            db.scalars(
                select(Farmer)
                .where(Farmer.deleted_at.is_(None))
                .order_by(Farmer.farmer_code.asc())
            ).all()
        )

        if len(products) < 16 or len(customers) < 6 or len(farmers) < 4:
            raise RuntimeError(
                f"Need at least 16 products, 6 customers, 4 farmers; found "
                f"{len(products)} products, {len(customers)} customers, {len(farmers)} farmers."
            )

        selected_products = products[:16]
        prices = {p.id: _get_selling_and_purchase_price(p) for p in selected_products}

        # 6 confirmed orders across all 16 products (some products in multiple orders)
        order_specs: list[tuple[str, int, str, str, list[tuple[int, str]]]] = [
            (
                f"ORD-{code_prefix}01",
                0,
                OrderSource.WHATSAPP.value,
                "06:30 AM - 08:00 AM",
                [(0, "45.000"), (1, "30.000"), (2, "25.000"), (3, "20.000"), (4, "18.000")],
            ),
            (
                f"ORD-{code_prefix}02",
                1,
                OrderSource.PHONE_CALL.value,
                "07:00 AM - 09:00 AM",
                [(0, "35.000"), (5, "40.000"), (6, "28.000"), (7, "22.000"), (8, "15.000")],
            ),
            (
                f"ORD-{code_prefix}03",
                2,
                OrderSource.WEB_PORTAL.value,
                "06:00 AM - 07:30 AM",
                [(1, "25.000"), (9, "32.000"), (10, "18.000"), (11, "24.000")],
            ),
            (
                f"ORD-{code_prefix}04",
                3,
                OrderSource.WHATSAPP.value,
                "07:30 AM - 09:30 AM",
                [(2, "20.000"), (12, "30.000"), (13, "16.000"), (14, "26.000"), (15, "40.000")],
            ),
            (
                f"ORD-{code_prefix}05",
                4,
                OrderSource.MANUAL.value,
                "08:00 AM - 10:00 AM",
                [(3, "15.000"), (5, "20.000"), (9, "18.000"), (12, "12.000")],
            ),
            (
                f"ORD-{code_prefix}06",
                5,
                OrderSource.WHATSAPP.value,
                "06:30 AM - 08:30 AM",
                [(6, "14.000"), (10, "12.000"), (14, "14.000"), (15, "20.000")],
            ),
        ]

        created_orders = 0
        for order_num, cust_idx, source, window, line_specs in order_specs:
            existing = db.scalar(select(Order).where(Order.order_number == order_num))
            if existing is not None:
                continue
            customer = customers[cust_idx]
            subtotal = Decimal("0.00")
            order_items: list[OrderItem] = []
            for prod_idx, qty_str in line_specs:
                prod = selected_products[prod_idx]
                sell_price, _ = prices[prod.id]
                qty = _q3(Decimal(qty_str))
                line_total = _q2(sell_price * qty)
                subtotal += line_total
                order_items.append(
                    OrderItem(
                        product_id=prod.id,
                        product_code_snapshot=prod.product_code,
                        product_name_snapshot=prod.name,
                        hindi_name_snapshot=prod.hindi_name,
                        unit=prod.base_unit,
                        quantity=qty,
                        unit_selling_price=sell_price,
                        line_total=line_total,
                    )
                )

            order = Order(
                order_number=order_num,
                customer_id=customer.id,
                source=source,
                status=OrderStatus.CONFIRMED.value,
                payment_status=PaymentStatus.UNPAID.value,
                subtotal_amount=_q2(subtotal),
                discount_amount=Decimal("0.00"),
                delivery_charges=Decimal("0.00"),
                total_amount=_q2(subtotal),
                requested_delivery_date=target_date,
                requested_delivery_time=window,
                delivery_address=customer.delivery_address,
                payment_method=customer.preferred_payment_method,
                customer_notes="Demo confirmed order for daily procurement planning.",
                confirmed_at=now,
                items=order_items,
                status_history=[
                    OrderStatusHistory(
                        from_status=OrderStatus.PENDING.value,
                        to_status=OrderStatus.CONFIRMED.value,
                        reason="Demo procurement seed confirmation",
                    )
                ],
            )
            db.add(order)
            created_orders += 1

        # 4 purchase orders covering some items fully, some partially, leaving others short
        po_specs: list[tuple[str, int, str, str, list[tuple[int, str, str | None]]]] = [
            (
                f"PO-{code_prefix}01",
                0,
                PurchaseOrderStatus.CONFIRMED.value,
                FarmerResponseStatus.ACCEPTED.value,
                [(0, "80.000", "80.000"), (1, "30.000", "30.000"), (2, "45.000", "45.000")],
            ),
            (
                f"PO-{code_prefix}02",
                1,
                PurchaseOrderStatus.AWAITING_CONFIRMATION.value,
                FarmerResponseStatus.AWAITING_RESPONSE.value,
                [(3, "20.000", None), (4, "18.000", None), (5, "35.000", None)],
            ),
            (
                f"PO-{code_prefix}03",
                2,
                PurchaseOrderStatus.CONFIRMED.value,
                FarmerResponseStatus.ACCEPTED.value,
                [(6, "42.000", "42.000"), (9, "50.000", "50.000")],
            ),
            (
                f"PO-{code_prefix}04",
                3,
                PurchaseOrderStatus.DRAFT.value,
                FarmerResponseStatus.AWAITING_RESPONSE.value,
                [(12, "20.000", None), (15, "30.000", None)],
            ),
        ]

        created_pos = 0
        for po_num, farmer_idx, po_status, response_status, line_specs in po_specs:
            existing = db.scalar(select(PurchaseOrder).where(PurchaseOrder.po_number == po_num))
            if existing is not None:
                continue
            farmer = farmers[farmer_idx]
            total_amt = Decimal("0.00")
            po_items: list[PurchaseOrderItem] = []
            for prod_idx, req_str, conf_str in line_specs:
                prod = selected_products[prod_idx]
                _, purchase_price = prices[prod.id]
                req_qty = _q3(Decimal(req_str))
                conf_qty = _q3(Decimal(conf_str)) if conf_str is not None else None
                line_total = _q2(purchase_price * (conf_qty if conf_qty is not None else req_qty))
                total_amt += line_total
                po_items.append(
                    PurchaseOrderItem(
                        product_id=prod.id,
                        product_code_snapshot=prod.product_code,
                        product_name_snapshot=prod.name,
                        hindi_name_snapshot=prod.hindi_name,
                        unit=prod.base_unit,
                        required_quantity=req_qty,
                        confirmed_quantity=conf_qty,
                        agreed_purchase_price=purchase_price,
                        line_total=line_total,
                    )
                )

            po = PurchaseOrder(
                po_number=po_num,
                farmer_id=farmer.id,
                demand_date=target_date,
                status=po_status,
                farmer_response=response_status,
                responded_at=now if response_status == FarmerResponseStatus.ACCEPTED.value else None,
                expected_collection_date=target_date,
                expected_collection_time="05:30 AM - 07:00 AM",
                pickup_address=farmer.pickup_address,
                total_amount=_q2(total_amt),
                is_manual_stock=False,
                notes="Demo purchase order for procurement planning.",
                items=po_items,
                status_history=[
                    PurchaseOrderStatusHistory(
                        from_status=None,
                        to_status=po_status,
                        reason="Demo procurement seed",
                    )
                ],
            )
            db.add(po)
            created_pos += 1

        # 2 demand adjustments showing buffer overrides
        adj_specs = [
            (selected_products[1], Decimal("65.000"), "Weekend hotel walk-in buffer (+10 kg)"),
            (selected_products[7], Decimal("30.000"), "Morning mandi reserve buffer (+8 kg)"),
        ]
        created_adj = 0
        for prod, qty, reason in adj_specs:
            existing = db.scalar(
                select(ProcurementDemandAdjustment).where(
                    ProcurementDemandAdjustment.target_date == target_date,
                    ProcurementDemandAdjustment.product_id == prod.id,
                )
            )
            if existing is not None:
                continue
            db.add(
                ProcurementDemandAdjustment(
                    target_date=target_date,
                    product_id=prod.id,
                    adjusted_quantity=qty,
                    reason=reason,
                )
            )
            created_adj += 1

        db.flush()
        summary = ProcurementService(db).get_daily_demand(target_date)
        print(
            f"Seeded {created_orders} orders, {created_pos} POs, {created_adj} adjustments "
            f"for {target_date}. "
            f"Summary -> total_products={summary.total_products}, "
            f"shortage_items={summary.total_shortage_items}, "
            f"total_estimated_cost={summary.total_estimated_cost}"
        )


if __name__ == "__main__":
    seed_procurement_demo()
