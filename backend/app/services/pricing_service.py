"""Business logic for Market Price Management and Pricing Engine (MVP)."""

import math
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ForbiddenException, NotFoundException
from app.core.security import utc_now
from app.models.pricing import DailyMarketPrice, PriceApprovalStatus, ProductPricingRule
from app.models.product import ProductPrice
from app.repositories.pricing_repo import PricingRepository
from app.repositories.product_repo import ProductRepository
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.pricing import (
    BulkMarketPriceUpsertRequest,
    BulkPricingProposalRequest,
    DailyMarketPriceResponse,
    PriceApprovalActionRequest,
    PriceSuggestionResponse,
    PricingCalculationMetrics,
    PricingHistoryItemResponse,
    PricingWorkspaceRowResponse,
    ProductPricingRuleResponse,
    ProductPricingRuleUpsertRequest,
)
from app.schemas.product import ProductPriceResponse
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.services.product_service import ProductService
from app.utils.datetime import to_business_timezone

TWO_PLACES = Decimal("0.01")
HUNDRED = Decimal("100")


def _q2(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class PricingService:
    """Service orchestrating daily market rates, pricing rules, suggestions, and publishing."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = PricingRepository(db)
        self.product_repo = ProductRepository(db)
        self.product_service = ProductService(db)
        self.audit = AuditService(db)

    @staticmethod
    def calculate_metrics(
        *,
        purchase_price: Decimal,
        selling_price: Decimal,
        operating_cost_per_unit: Decimal,
        wastage_percent: Decimal,
        min_margin_percent: Decimal,
        farmer_existing_price: Decimal | None = None,
        customer_existing_price: Decimal | None = None,
    ) -> PricingCalculationMetrics:
        if purchase_price < Decimal("0") or selling_price < Decimal("0"):
            raise AppException(
                message="Prices cannot be negative.",
                code="INVALID_PRICE",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        if wastage_percent < Decimal("0") or wastage_percent >= HUNDRED:
            raise AppException(
                message="Wastage percentage must be between 0 and 99.99.",
                code="INVALID_WASTAGE_PERCENT",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        wastage_rate = wastage_percent / HUNDRED
        sellable_factor = Decimal("1") - wastage_rate
        estimated_cost = _q2((purchase_price / sellable_factor) + operating_cost_per_unit)
        contribution = _q2(selling_price - estimated_cost)
        if selling_price > Decimal("0"):
            margin_percent = _q2((contribution / selling_price) * HUNDRED)
        elif contribution < Decimal("0"):
            margin_percent = Decimal("-100.00")
        else:
            margin_percent = Decimal("0.00")

        farmer_benefit_rs: Decimal | None = None
        farmer_benefit_percent: Decimal | None = None
        if farmer_existing_price is not None:
            farmer_benefit_rs = _q2(purchase_price - farmer_existing_price)
            if farmer_existing_price > Decimal("0"):
                farmer_benefit_percent = _q2((farmer_benefit_rs / farmer_existing_price) * HUNDRED)
            else:
                farmer_benefit_percent = Decimal("0.00")

        customer_savings_rs: Decimal | None = None
        customer_savings_percent: Decimal | None = None
        if customer_existing_price is not None:
            customer_savings_rs = _q2(customer_existing_price - selling_price)
            if customer_existing_price > Decimal("0"):
                customer_savings_percent = _q2(
                    (customer_savings_rs / customer_existing_price) * HUNDRED
                )
            else:
                customer_savings_percent = Decimal("0.00")

        is_negative = contribution < Decimal("0")
        is_below_min = margin_percent < min_margin_percent
        return PricingCalculationMetrics(
            farmer_benefit_rs=farmer_benefit_rs,
            farmer_benefit_percent=farmer_benefit_percent,
            customer_savings_rs=customer_savings_rs,
            customer_savings_percent=customer_savings_percent,
            estimated_cost_per_unit=estimated_cost,
            contribution_per_unit=contribution,
            contribution_margin_percent=margin_percent,
            is_negative_margin=is_negative,
            is_below_min_margin=is_below_min,
        )

    def suggest_prices(
        self,
        *,
        product_id: UUID,
        market_price: DailyMarketPrice,
        rule: ProductPricingRuleResponse,
    ) -> PriceSuggestionResponse:
        suggested_purchase = _q2(
            max(Decimal("0.00"), market_price.farmer_existing_price + rule.target_farmer_benefit_rs)
        )
        suggested_selling = _q2(
            max(
                Decimal("0.00"),
                market_price.customer_existing_price - rule.target_customer_discount_rs,
            )
        )
        metrics = self.calculate_metrics(
            purchase_price=suggested_purchase,
            selling_price=suggested_selling,
            operating_cost_per_unit=rule.estimated_operating_cost_per_unit,
            wastage_percent=rule.estimated_wastage_percent,
            min_margin_percent=rule.min_margin_percent,
            farmer_existing_price=market_price.farmer_existing_price,
            customer_existing_price=market_price.customer_existing_price,
        )
        min_viable_selling: Decimal | None = None
        if rule.min_margin_percent < HUNDRED:
            min_viable_selling = _q2(
                metrics.estimated_cost_per_unit
                / (Decimal("1") - (rule.min_margin_percent / HUNDRED))
            )

        warnings: list[str] = []
        if metrics.is_negative_margin:
            warnings.append("Suggested selling price results in a negative contribution.")
        elif metrics.is_below_min_margin:
            warnings.append(
                f"Estimated margin ({metrics.contribution_margin_percent}%) is below "
                f"minimum required ({rule.min_margin_percent}%)."
            )
        if (
            metrics.farmer_benefit_rs is not None
            and metrics.farmer_benefit_rs < rule.target_farmer_benefit_rs
        ):
            warnings.append("Target farmer benefit could not be met.")
        if (
            metrics.customer_savings_rs is not None
            and metrics.customer_savings_rs < rule.target_customer_discount_rs
        ):
            warnings.append("Target customer discount could not be met.")

        objectives_met = len(warnings) == 0
        warning_msg = (
            "All three pricing objectives cannot be achieved simultaneously: " + " ".join(warnings)
            if warnings
            else None
        )
        return PriceSuggestionResponse(
            product_id=product_id,
            suggested_purchase_price=suggested_purchase,
            suggested_selling_price=suggested_selling,
            minimum_viable_selling_price=min_viable_selling,
            objectives_met=objectives_met,
            warning_message=warning_msg,
            metrics=metrics,
        )

    @staticmethod
    def _default_rule(product_id: UUID) -> ProductPricingRuleResponse:
        return ProductPricingRuleResponse(
            product_id=product_id,
            target_farmer_benefit_rs=Decimal("0.00"),
            target_customer_discount_rs=Decimal("0.00"),
            estimated_operating_cost_per_unit=Decimal("0.00"),
            estimated_wastage_percent=Decimal("0.00"),
            min_margin_percent=Decimal("10.00"),
            updated_at=None,
        )

    @staticmethod
    def _serialize_rule(rule: ProductPricingRule) -> ProductPricingRuleResponse:
        return ProductPricingRuleResponse(
            product_id=rule.product_id,
            target_farmer_benefit_rs=rule.target_farmer_benefit_rs,
            target_customer_discount_rs=rule.target_customer_discount_rs,
            estimated_operating_cost_per_unit=rule.estimated_operating_cost_per_unit,
            estimated_wastage_percent=rule.estimated_wastage_percent,
            min_margin_percent=rule.min_margin_percent,
            updated_at=rule.updated_at,
        )

    @staticmethod
    def _serialize_market_price(
        mp: DailyMarketPrice,
        *,
        product_code: str,
        product_name: str,
        hindi_name: str,
        base_unit: str,
    ) -> DailyMarketPriceResponse:
        return DailyMarketPriceResponse(
            id=mp.id,
            product_id=mp.product_id,
            product_code=product_code,
            product_name=product_name,
            hindi_name=hindi_name,
            base_unit=base_unit,
            price_date=mp.price_date,
            farmer_existing_price=mp.farmer_existing_price,
            mandi_wholesale_price=mp.mandi_wholesale_price,
            customer_existing_price=mp.customer_existing_price,
            market_name=mp.market_name,
            source_type=mp.source_type,
            notes=mp.notes,
            created_at=mp.created_at,
        )

    def bulk_upsert_market_prices(
        self,
        payload: BulkMarketPriceUpsertRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> list[DailyMarketPriceResponse]:
        results: list[DailyMarketPriceResponse] = []
        for item in payload.items:
            product = self.product_repo.get_by_id(item.product_id)
            if product is None:
                raise NotFoundException(message=f"Product {item.product_id} not found.")
            row = self.repo.upsert_daily_market_price(
                product_id=product.id,
                price_date=item.price_date,
                farmer_existing_price=item.farmer_existing_price,
                mandi_wholesale_price=item.mandi_wholesale_price,
                customer_existing_price=item.customer_existing_price,
                market_name=item.market_name,
                source_type=item.source_type,
                notes=item.notes,
                created_by=str(actor.user.id),
            )
            results.append(
                self._serialize_market_price(
                    row,
                    product_code=product.product_code,
                    product_name=product.name,
                    hindi_name=product.hindi_name,
                    base_unit=product.base_unit,
                )
            )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="daily_market_price",
            target_entity_id=results[0].id if results else None,
            action="market_price.bulk_upserted",
            ip_address=ip_address,
            details={"count": len(results)},
        )
        return results

    def list_market_prices(
        self,
        *,
        product_id: UUID | None = None,
        price_date: date | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> PaginatedResponse[DailyMarketPriceResponse]:
        offset = (page - 1) * page_size
        rows, total = self.repo.list_daily_market_prices(
            product_id=product_id,
            price_date=price_date,
            search=search,
            offset=offset,
            limit=page_size,
        )
        items = [
            self._serialize_market_price(
                mp,
                product_code=prod.product_code,
                product_name=prod.name,
                hindi_name=prod.hindi_name,
                base_unit=prod.base_unit,
            )
            for mp, prod in rows
        ]
        return PaginatedResponse(
            data=items,
            meta=PaginatedMeta(
                page=page,
                page_size=page_size,
                total_items=total,
                total_pages=max(1, math.ceil(total / page_size)) if total else 1,
            ),
        )

    def upsert_rule(
        self,
        product_id: UUID,
        payload: ProductPricingRuleUpsertRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProductPricingRuleResponse:
        product = self.product_repo.get_by_id(product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        rule = self.repo.upsert_rule(
            product_id=product.id,
            target_farmer_benefit_rs=payload.target_farmer_benefit_rs,
            target_customer_discount_rs=payload.target_customer_discount_rs,
            estimated_operating_cost_per_unit=payload.estimated_operating_cost_per_unit,
            estimated_wastage_percent=payload.estimated_wastage_percent,
            min_margin_percent=payload.min_margin_percent,
            updated_by=actor.user.id,
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product_pricing_rule",
            target_entity_id=rule.id,
            action="pricing_rule.updated",
            ip_address=ip_address,
            details={"product_id": str(product.id)},
        )
        return self._serialize_rule(rule)

    def submit_bulk_proposals(
        self,
        payload: BulkPricingProposalRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> list[ProductPriceResponse]:
        can_approve = actor.has_permission("pricing.approve")
        today = to_business_timezone(utc_now()).date()
        created: list[ProductPriceResponse] = []

        for item in payload.items:
            product = self.product_repo.get_by_id(item.product_id)
            if product is None:
                raise NotFoundException(message=f"Product {item.product_id} not found.")
            if item.is_override and not (item.override_reason and item.override_reason.strip()):
                raise AppException(
                    message=f"Override reason is required for {product.name}.",
                    code="OVERRIDE_REASON_REQUIRED",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )

            rule_obj = self.repo.get_rule_by_product(product.id)
            rule = self._serialize_rule(rule_obj) if rule_obj else self._default_rule(product.id)
            latest_mp = self.repo.get_latest_market_prices_by_product([product.id]).get(product.id)

            op_cost = (
                item.operating_cost_per_unit
                if item.operating_cost_per_unit is not None
                else rule.estimated_operating_cost_per_unit
            )
            wastage_pct = (
                item.wastage_percent
                if item.wastage_percent is not None
                else rule.estimated_wastage_percent
            )
            min_margin = (
                item.min_margin_percent
                if item.min_margin_percent is not None
                else rule.min_margin_percent
            )
            metrics = self.calculate_metrics(
                purchase_price=item.farmer_purchase_price,
                selling_price=item.customer_selling_price,
                operating_cost_per_unit=op_cost,
                wastage_percent=wastage_pct,
                min_margin_percent=min_margin,
                farmer_existing_price=latest_mp.farmer_existing_price if latest_mp else None,
                customer_existing_price=latest_mp.customer_existing_price if latest_mp else None,
            )

            if item.publish_immediately and not can_approve:
                raise ForbiddenException(
                    message="Publishing prices directly requires pricing.approve permission."
                )

            approved_now = bool(
                actor.is_super_admin or (item.publish_immediately and can_approve)
            )
            make_current = approved_now and item.effective_date <= today
            approved_at: datetime | None = utc_now() if approved_now else None

            price = ProductPrice(
                product_id=product.id,
                farmer_purchase_price=item.farmer_purchase_price,
                customer_selling_price=item.customer_selling_price,
                reference_mandi_price=latest_mp.mandi_wholesale_price if latest_mp else None,
                effective_date=item.effective_date,
                is_current=make_current,
                approval_status=(
                    PriceApprovalStatus.APPROVED.value
                    if approved_now
                    else PriceApprovalStatus.PENDING_APPROVAL.value
                ),
                approved_by=actor.user.id if approved_now else None,
                approved_at=approved_at,
                farmer_existing_price=latest_mp.farmer_existing_price if latest_mp else None,
                customer_existing_price=latest_mp.customer_existing_price if latest_mp else None,
                operating_cost_per_unit=op_cost,
                wastage_percent=wastage_pct,
                min_margin_percent=min_margin,
                estimated_cost_per_unit=metrics.estimated_cost_per_unit,
                contribution_per_unit=metrics.contribution_per_unit,
                contribution_margin_percent=metrics.contribution_margin_percent,
                is_override=item.is_override,
                override_reason=item.override_reason.strip() if item.override_reason else None,
                created_by=str(actor.user.id),
            )
            self.repo.create_price_record(price, make_current=make_current)
            created.append(self.product_service.serialize_price(price, actor))

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product_price",
            target_entity_id=created[0].id if created else None,
            action="product_price.bulk_submitted",
            ip_address=ip_address,
            details={"count": len(created)},
        )
        return created

    def decide_price(
        self,
        price_id: UUID,
        payload: PriceApprovalActionRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProductPriceResponse:
        price = self.repo.get_price_by_id(price_id)
        if price is None:
            raise NotFoundException(message="Price record not found.")
        if price.approval_status != PriceApprovalStatus.PENDING_APPROVAL.value:
            raise AppException(
                message="Only pending price proposals can be approved or rejected.",
                code="INVALID_PRICE_STATUS",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if payload.action == "approve":
            if not actor.is_super_admin and price.created_by == str(actor.user.id):
                raise ForbiddenException(
                    message="Maker-checker violation: you cannot approve your own price proposal."
                )
            make_current = price.effective_date <= to_business_timezone(utc_now()).date()
            self.repo.approve_price_record(
                price,
                approved_by=actor.user.id,
                approved_at=utc_now(),
                make_current=make_current,
            )
            self.audit.log_action(
                actor_id=actor.user.id,
                target_entity_type="product_price",
                target_entity_id=price.id,
                action="product_price.approved",
                ip_address=ip_address,
                details={
                    "product_id": str(price.product_id),
                    "is_current": price.is_current,
                    "reason": payload.reason,
                },
            )
        else:
            price.approval_status = PriceApprovalStatus.REJECTED.value
            price.is_current = False
            price.approved_by = actor.user.id
            price.approved_at = utc_now()
            self.db.flush()
            self.audit.log_action(
                actor_id=actor.user.id,
                target_entity_type="product_price",
                target_entity_id=price.id,
                action="product_price.rejected",
                ip_address=ip_address,
                details={"product_id": str(price.product_id), "reason": payload.reason},
            )
        return self.product_service.serialize_price(price, actor)

    def get_workspace(
        self,
        actor: AuthenticatedActor,
        *,
        search: str | None = None,
        category_id: UUID | None = None,
        status_filter: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> PaginatedResponse[PricingWorkspaceRowResponse]:
        offset = (page - 1) * page_size
        products, total = self.product_repo.list_products(
            search=search,
            category_id=category_id,
            status=status_filter,
            offset=offset,
            limit=page_size,
        )
        product_ids = [p.id for p in products]
        market_map = self.repo.get_latest_market_prices_by_product(product_ids)
        rules_map = self.repo.get_rules_by_product(product_ids)
        pending_map = self.repo.get_pending_prices_by_product(product_ids)
        avail_stats = self.repo.get_farmer_availability_stats(product_ids)

        rows: list[PricingWorkspaceRowResponse] = []
        for product in products:
            mp = market_map.get(product.id)
            mp_resp = (
                self._serialize_market_price(
                    mp,
                    product_code=product.product_code,
                    product_name=product.name,
                    hindi_name=product.hindi_name,
                    base_unit=product.base_unit,
                )
                if mp is not None
                else None
            )
            rule_obj = rules_map.get(product.id)
            rule_resp = (
                self._serialize_rule(rule_obj)
                if rule_obj is not None
                else self._default_rule(product.id)
            )
            suggestion = (
                self.suggest_prices(product_id=product.id, market_price=mp, rule=rule_resp)
                if mp is not None
                else None
            )

            from app.utils.pricing import resolve_current_approved_price

            current_p = resolve_current_approved_price(product.prices)
            pending_p = pending_map.get(product.id)
            avail_count, latest_expected = avail_stats.get(product.id, (0, None))

            rows.append(
                PricingWorkspaceRowResponse(
                    product_id=product.id,
                    product_code=product.product_code,
                    product_name=product.name,
                    hindi_name=product.hindi_name,
                    category_name=product.category.name if product.category else "Uncategorized",
                    base_unit=product.base_unit,
                    status=product.status,
                    latest_market_price=mp_resp,
                    rule=rule_resp,
                    suggestion=suggestion,
                    current_price=(
                        self.product_service.serialize_price(current_p, actor)
                        if current_p is not None
                        else None
                    ),
                    pending_price=(
                        self.product_service.serialize_price(pending_p, actor)
                        if pending_p is not None
                        else None
                    ),
                    farmer_availability_count=avail_count,
                    latest_farmer_expected_price=latest_expected,
                )
            )
        return PaginatedResponse(
            data=rows,
            meta=PaginatedMeta(
                page=page,
                page_size=page_size,
                total_items=total,
                total_pages=max(1, math.ceil(total / page_size)) if total else 1,
            ),
        )

    def list_history(
        self,
        actor: AuthenticatedActor,
        *,
        product_id: UUID | None = None,
        approval_status: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> PaginatedResponse[PricingHistoryItemResponse]:
        offset = (page - 1) * page_size
        rows, total = self.repo.list_price_history(
            product_id=product_id,
            approval_status=approval_status,
            search=search,
            offset=offset,
            limit=page_size,
        )
        items = [
            PricingHistoryItemResponse(
                price=self.product_service.serialize_price(price, actor),
                product_code=prod.product_code,
                product_name=prod.name,
                hindi_name=prod.hindi_name,
                base_unit=prod.base_unit,
            )
            for price, prod in rows
        ]
        return PaginatedResponse(
            data=items,
            meta=PaginatedMeta(
                page=page,
                page_size=page_size,
                total_items=total,
                total_pages=max(1, math.ceil(total / page_size)) if total else 1,
            ),
        )
