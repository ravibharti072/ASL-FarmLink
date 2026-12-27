"""Repository for DailyMarketPrice, ProductPricingRule, and ProductPrice queries."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import desc, func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.models.farmer import FarmerProduceAvailability
from app.models.pricing import DailyMarketPrice, PriceApprovalStatus, ProductPricingRule
from app.models.product import Product, ProductPrice


class PricingRepository:
    """SQLAlchemy 2.x repository for market prices, pricing rules, and price history."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_market_price_by_product_date(
        self, product_id: UUID, price_date
    ) -> DailyMarketPrice | None:
        return self.db.scalar(
            select(DailyMarketPrice).where(
                DailyMarketPrice.product_id == product_id,
                DailyMarketPrice.price_date == price_date,
            )
        )

    def upsert_daily_market_price(
        self,
        *,
        product_id: UUID,
        price_date,
        farmer_existing_price: Decimal,
        mandi_wholesale_price: Decimal,
        customer_existing_price: Decimal,
        market_name: str,
        source_type: str,
        notes: str | None,
        created_by: str | None,
    ) -> DailyMarketPrice:
        existing = self.get_market_price_by_product_date(product_id, price_date)
        if existing is not None:
            existing.farmer_existing_price = farmer_existing_price
            existing.mandi_wholesale_price = mandi_wholesale_price
            existing.customer_existing_price = customer_existing_price
            existing.market_name = market_name.strip()
            existing.source_type = source_type.strip() or "manual"
            existing.notes = notes.strip() if notes else None
            self.db.flush()
            return existing

        row = DailyMarketPrice(
            product_id=product_id,
            price_date=price_date,
            farmer_existing_price=farmer_existing_price,
            mandi_wholesale_price=mandi_wholesale_price,
            customer_existing_price=customer_existing_price,
            market_name=market_name.strip(),
            source_type=source_type.strip() or "manual",
            notes=notes.strip() if notes else None,
            created_by=created_by,
        )
        self.db.add(row)
        self.db.flush()
        return row

    def list_daily_market_prices(
        self,
        *,
        product_id: UUID | None = None,
        price_date=None,
        search: str | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> tuple[list[tuple[DailyMarketPrice, Product]], int]:
        stmt = (
            select(DailyMarketPrice, Product)
            .join(Product, DailyMarketPrice.product_id == Product.id)
            .where(Product.deleted_at.is_(None))
        )
        count_stmt = (
            select(func.count(DailyMarketPrice.id))
            .join(Product, DailyMarketPrice.product_id == Product.id)
            .where(Product.deleted_at.is_(None))
        )
        if product_id is not None:
            stmt = stmt.where(DailyMarketPrice.product_id == product_id)
            count_stmt = count_stmt.where(DailyMarketPrice.product_id == product_id)
        if price_date is not None:
            stmt = stmt.where(DailyMarketPrice.price_date == price_date)
            count_stmt = count_stmt.where(DailyMarketPrice.price_date == price_date)
        if search:
            from app.core.security import escape_like

            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                Product.name.ilike(pat, escape="\\"),
                Product.hindi_name.ilike(pat, escape="\\"),
                Product.product_code.ilike(pat, escape="\\"),
                DailyMarketPrice.market_name.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        total = int(self.db.scalar(count_stmt) or 0)
        rows = list(
            self.db.execute(
                stmt.order_by(
                    desc(DailyMarketPrice.price_date), desc(DailyMarketPrice.created_at)
                )
                .offset(offset)
                .limit(limit)
            ).all()
        )
        return [(r[0], r[1]) for r in rows], total

    def get_latest_market_prices_by_product(
        self, product_ids: list[UUID]
    ) -> dict[UUID, DailyMarketPrice]:
        if not product_ids:
            return {}
        rows = list(
            self.db.scalars(
                select(DailyMarketPrice)
                .where(DailyMarketPrice.product_id.in_(product_ids))
                .order_by(desc(DailyMarketPrice.price_date), desc(DailyMarketPrice.created_at))
            ).all()
        )
        latest: dict[UUID, DailyMarketPrice] = {}
        for row in rows:
            if row.product_id not in latest:
                latest[row.product_id] = row
        return latest

    def get_rule_by_product(self, product_id: UUID) -> ProductPricingRule | None:
        return self.db.scalar(
            select(ProductPricingRule).where(ProductPricingRule.product_id == product_id)
        )

    def get_rules_by_product(self, product_ids: list[UUID]) -> dict[UUID, ProductPricingRule]:
        if not product_ids:
            return {}
        rows = list(
            self.db.scalars(
                select(ProductPricingRule).where(ProductPricingRule.product_id.in_(product_ids))
            ).all()
        )
        return {r.product_id: r for r in rows}

    def upsert_rule(
        self,
        *,
        product_id: UUID,
        target_farmer_benefit_rs: Decimal,
        target_customer_discount_rs: Decimal,
        estimated_operating_cost_per_unit: Decimal,
        estimated_wastage_percent: Decimal,
        min_margin_percent: Decimal,
        updated_by: UUID,
    ) -> ProductPricingRule:
        rule = self.get_rule_by_product(product_id)
        if rule is None:
            rule = ProductPricingRule(
                product_id=product_id,
                target_farmer_benefit_rs=target_farmer_benefit_rs,
                target_customer_discount_rs=target_customer_discount_rs,
                estimated_operating_cost_per_unit=estimated_operating_cost_per_unit,
                estimated_wastage_percent=estimated_wastage_percent,
                min_margin_percent=min_margin_percent,
                updated_by=updated_by,
            )
            self.db.add(rule)
        else:
            rule.target_farmer_benefit_rs = target_farmer_benefit_rs
            rule.target_customer_discount_rs = target_customer_discount_rs
            rule.estimated_operating_cost_per_unit = estimated_operating_cost_per_unit
            rule.estimated_wastage_percent = estimated_wastage_percent
            rule.min_margin_percent = min_margin_percent
            rule.updated_by = updated_by
        self.db.flush()
        return rule

    def get_price_by_id(self, price_id: UUID) -> ProductPrice | None:
        return self.db.scalar(
            select(ProductPrice)
            .options(selectinload(ProductPrice.product))
            .where(ProductPrice.id == price_id)
        )

    def get_pending_prices_by_product(self, product_ids: list[UUID]) -> dict[UUID, ProductPrice]:
        if not product_ids:
            return {}
        rows = list(
            self.db.scalars(
                select(ProductPrice)
                .where(
                    ProductPrice.product_id.in_(product_ids),
                    ProductPrice.approval_status == PriceApprovalStatus.PENDING_APPROVAL.value,
                )
                .order_by(desc(ProductPrice.created_at))
            ).all()
        )
        pending: dict[UUID, ProductPrice] = {}
        for row in rows:
            if row.product_id not in pending:
                pending[row.product_id] = row
        return pending

    def get_farmer_availability_stats(
        self, product_ids: list[UUID]
    ) -> dict[UUID, tuple[int, Decimal | None]]:
        if not product_ids:
            return {}
        rows = list(
            self.db.scalars(
                select(FarmerProduceAvailability)
                .where(FarmerProduceAvailability.product_id.in_(product_ids))
                .order_by(
                    desc(FarmerProduceAvailability.availability_date),
                    desc(FarmerProduceAvailability.created_at),
                )
            ).all()
        )
        counts: dict[UUID, int] = {}
        latest_prices: dict[UUID, Decimal | None] = {}
        for row in rows:
            if row.product_id is None:
                continue
            counts[row.product_id] = counts.get(row.product_id, 0) + 1
            if row.product_id not in latest_prices:
                latest_prices[row.product_id] = row.expected_purchase_price
        return {pid: (counts[pid], latest_prices.get(pid)) for pid in counts}

    def create_price_record(self, price: ProductPrice, *, make_current: bool) -> ProductPrice:
        if make_current:
            self.db.execute(
                update(ProductPrice)
                .where(
                    ProductPrice.product_id == price.product_id,
                    ProductPrice.is_current.is_(True),
                )
                .values(is_current=False)
                .execution_options(synchronize_session=False)
            )
        self.db.add(price)
        self.db.flush()
        return price

    def approve_price_record(
        self,
        price: ProductPrice,
        *,
        approved_by: UUID,
        approved_at: datetime,
        make_current: bool,
    ) -> ProductPrice:
        if make_current:
            self.db.execute(
                update(ProductPrice)
                .where(
                    ProductPrice.product_id == price.product_id,
                    ProductPrice.is_current.is_(True),
                    ProductPrice.id != price.id,
                )
                .values(is_current=False)
                .execution_options(synchronize_session=False)
            )
            price.is_current = True
        price.approval_status = PriceApprovalStatus.APPROVED.value
        price.approved_by = approved_by
        price.approved_at = approved_at
        self.db.flush()
        return price

    def list_price_history(
        self,
        *,
        product_id: UUID | None = None,
        approval_status: str | None = None,
        search: str | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> tuple[list[tuple[ProductPrice, Product]], int]:
        stmt = (
            select(ProductPrice, Product)
            .join(Product, ProductPrice.product_id == Product.id)
            .where(Product.deleted_at.is_(None))
        )
        count_stmt = (
            select(func.count(ProductPrice.id))
            .join(Product, ProductPrice.product_id == Product.id)
            .where(Product.deleted_at.is_(None))
        )
        if product_id is not None:
            stmt = stmt.where(ProductPrice.product_id == product_id)
            count_stmt = count_stmt.where(ProductPrice.product_id == product_id)
        if approval_status:
            stmt = stmt.where(ProductPrice.approval_status == approval_status)
            count_stmt = count_stmt.where(ProductPrice.approval_status == approval_status)
        if search:
            from app.core.security import escape_like

            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                Product.name.ilike(pat, escape="\\"),
                Product.hindi_name.ilike(pat, escape="\\"),
                Product.product_code.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        total = int(self.db.scalar(count_stmt) or 0)
        rows = list(
            self.db.execute(
                stmt.order_by(desc(ProductPrice.effective_date), desc(ProductPrice.created_at))
                .offset(offset)
                .limit(limit)
            ).all()
        )
        return [(r[0], r[1]) for r in rows], total
