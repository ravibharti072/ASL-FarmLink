"""Service layer for Product Catalogue (MVP), pricing history, unit conversion, and CSV import."""

import csv
import io
from decimal import Decimal, InvalidOperation
from uuid import UUID

from fastapi import status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ConflictException, NotFoundException
from app.models.farmer import FarmerProduceAvailability
from app.models.identity import AccountCategory
from app.models.product import Product, ProductCategory, ProductPrice, ProductStatus
from app.repositories.product_repo import ProductRepository
from app.schemas.product import (
    ProductCategoryCreateRequest,
    ProductCategoryUpdateRequest,
    ProductCreateRequest,
    ProductCSVErrorItem,
    ProductCSVImportResponse,
    ProductPriceCreateRequest,
    ProductPriceResponse,
    ProductUpdateRequest,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.utils.datetime import utc_now


def _slugify(value: str) -> str:
    return "-".join(value.strip().lower().split())


class ProductService:
    """Business logic for centralized product catalogue and pricing."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = ProductRepository(db)
        self.audit = AuditService(db)

    def can_view_internal_prices(self, actor: AuthenticatedActor) -> bool:
        """External portal users must NEVER see farmer purchase prices or company margins."""
        if not actor.is_super_admin and actor.user.account_category not in {
            AccountCategory.PLATFORM_ADMIN.value,
            AccountCategory.INTERNAL_STAFF.value,
        }:
            return False
        return actor.has_permission("pricing.read") or actor.has_permission("procurement.read")

    def serialize_price(
        self, price: ProductPrice, actor: AuthenticatedActor
    ) -> ProductPriceResponse:
        show_internal = self.can_view_internal_prices(actor)
        return ProductPriceResponse(
            id=price.id,
            product_id=price.product_id,
            farmer_purchase_price=price.farmer_purchase_price if show_internal else None,
            customer_selling_price=price.customer_selling_price,
            reference_mandi_price=price.reference_mandi_price if show_internal else None,
            effective_date=price.effective_date,
            is_current=price.is_current,
            approval_status=price.approval_status,
            farmer_existing_price=price.farmer_existing_price if show_internal else None,
            customer_existing_price=price.customer_existing_price if show_internal else None,
            operating_cost_per_unit=price.operating_cost_per_unit if show_internal else None,
            wastage_percent=price.wastage_percent if show_internal else None,
            min_margin_percent=price.min_margin_percent if show_internal else None,
            estimated_cost_per_unit=price.estimated_cost_per_unit if show_internal else None,
            contribution_per_unit=price.contribution_per_unit if show_internal else None,
            contribution_margin_percent=(
                price.contribution_margin_percent if show_internal else None
            ),
            is_override=price.is_override if show_internal else False,
            override_reason=price.override_reason if show_internal else None,
            approved_at=price.approved_at,
            created_at=price.created_at,
        )

    def create_category(
        self,
        payload: ProductCategoryCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProductCategory:
        self.repo.ensure_default_categories()
        if self.repo.get_category_by_name_or_slug(payload.name) is not None:
            raise ConflictException(message="A product category with this name already exists.")
        cat = ProductCategory(
            name=payload.name.strip(),
            slug=_slugify(payload.name),
            description=payload.description.strip() if payload.description else None,
            is_active=True,
        )
        self.db.add(cat)
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product_category",
            target_entity_id=cat.id,
            action="product_category.created",
            ip_address=ip_address,
            details={"name": cat.name},
        )
        return cat

    def update_category(
        self,
        category_id: UUID,
        payload: ProductCategoryUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProductCategory:
        cat = self.repo.get_category_by_id(category_id)
        if cat is None:
            raise NotFoundException(message="Product category not found.")
        if payload.name is not None:
            existing = self.repo.get_category_by_name_or_slug(payload.name)
            if existing is not None and existing.id != cat.id:
                raise ConflictException(message="Another category already uses this name.")
            cat.name = payload.name.strip()
            cat.slug = _slugify(payload.name)
        if payload.description is not None:
            cat.description = payload.description.strip() or None
        if payload.is_active is not None:
            cat.is_active = payload.is_active
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product_category",
            target_entity_id=cat.id,
            action="product_category.updated",
            ip_address=ip_address,
        )
        return cat

    def _link_unlinked_farmer_availabilities(self, product: Product) -> None:
        """Retroactively link existing farmer availability records matching this product name."""
        from sqlalchemy import func, select

        candidates = list(
            self.db.scalars(
                select(FarmerProduceAvailability).where(
                    FarmerProduceAvailability.product_id.is_(None)
                )
            ).all()
        )
        names_to_match = {product.name.strip().lower(), product.hindi_name.strip().lower()}
        names_to_match.update(a.strip().lower() for a in (product.alternative_names or []))
        for avail in candidates:
            if avail.product_name.strip().lower() in names_to_match:
                avail.product_id = product.id
        self.db.flush()
        _ = func  # keep import clean

    def create_product(
        self,
        payload: ProductCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Product:
        self.repo.ensure_default_categories()
        cat = self.repo.get_category_by_id(payload.category_id)
        if cat is None:
            raise NotFoundException(message="Product category not found.")
        if self.repo.get_by_name(payload.name) is not None:
            raise ConflictException(message="A product with this name already exists.")

        alt_names = [a.strip() for a in payload.alternative_names if a.strip()]
        product = Product(
            product_code=self.repo.generate_next_code(),
            name=payload.name.strip(),
            hindi_name=payload.hindi_name.strip(),
            category_id=cat.id,
            base_unit=payload.base_unit,
            status=payload.status,
            image_url=payload.image_url.strip() if payload.image_url else None,
            alternative_names=alt_names,
            description=payload.description.strip() if payload.description else None,
            crate_to_base_factor=payload.crate_to_base_factor,
            bunch_to_base_factor=payload.bunch_to_base_factor,
            created_by=actor.user.id,
        )
        self.db.add(product)
        self.db.flush()
        self._link_unlinked_farmer_availabilities(product)

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product",
            target_entity_id=product.id,
            action="product.created",
            ip_address=ip_address,
            details={"product_code": product.product_code, "name": product.name},
        )
        return self.repo.get_by_id(product.id) or product

    def update_product(
        self,
        product_id: UUID,
        payload: ProductUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Product:
        product = self.repo.get_by_id(product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        if payload.name is not None:
            existing = self.repo.get_by_name(payload.name)
            if existing is not None and existing.id != product.id:
                raise ConflictException(message="Another product already uses this name.")
            product.name = payload.name.strip()
        if payload.hindi_name is not None:
            product.hindi_name = payload.hindi_name.strip()
        if payload.category_id is not None:
            if self.repo.get_category_by_id(payload.category_id) is None:
                raise NotFoundException(message="Product category not found.")
            product.category_id = payload.category_id
        if payload.base_unit is not None and payload.base_unit != product.base_unit:
            if self.repo.has_transactional_dependencies(product.id):
                raise ConflictException(
                    message="Cannot change base unit after product has linked records."
                )
            product.base_unit = payload.base_unit
        if payload.status is not None:
            product.status = payload.status
        if payload.image_url is not None:
            product.image_url = payload.image_url.strip() or None
        if payload.alternative_names is not None:
            product.alternative_names = [a.strip() for a in payload.alternative_names if a.strip()]
        if payload.description is not None:
            product.description = payload.description.strip() or None
        if payload.crate_to_base_factor is not None:
            product.crate_to_base_factor = payload.crate_to_base_factor
        if payload.bunch_to_base_factor is not None:
            product.bunch_to_base_factor = payload.bunch_to_base_factor
        self.db.flush()
        self._link_unlinked_farmer_availabilities(product)

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product",
            target_entity_id=product.id,
            action="product.updated",
            ip_address=ip_address,
            details={"product_code": product.product_code},
        )
        return self.repo.get_by_id(product.id) or product

    def set_status(
        self,
        product_id: UUID,
        new_status: ProductStatus,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Product:
        product = self.repo.get_by_id(product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        product.status = new_status.value
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product",
            target_entity_id=product.id,
            action=f"product.{new_status.value}",
            ip_address=ip_address,
        )
        return product

    def delete_product(
        self,
        product_id: UUID,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> None:
        product = self.repo.get_by_id(product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        if self.repo.has_transactional_dependencies(product_id):
            raise ConflictException(
                message=(
                    "Cannot delete product with existing farmer availability or "
                    "transactional dependencies. Deactivate it instead."
                )
            )
        product.deleted_at = utc_now()
        product.status = ProductStatus.INACTIVE.value
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product",
            target_entity_id=product.id,
            action="product.deleted",
            ip_address=ip_address,
        )

    def add_price(
        self,
        product_id: UUID,
        payload: ProductPriceCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProductPrice:
        product = self.repo.get_by_id(product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        from app.repositories.pricing_repo import PricingRepository
        from app.services.pricing_service import PricingService
        from app.utils.datetime import to_business_timezone

        pricing_repo = PricingRepository(self.db)
        rule = pricing_repo.get_rule_by_product(product.id)
        latest_mp = pricing_repo.get_latest_market_prices_by_product([product.id]).get(product.id)
        op_cost = rule.estimated_operating_cost_per_unit if rule else Decimal("0.00")
        wastage_pct = rule.estimated_wastage_percent if rule else Decimal("0.00")
        min_margin = rule.min_margin_percent if rule else Decimal("10.00")
        metrics = PricingService.calculate_metrics(
            purchase_price=payload.farmer_purchase_price,
            selling_price=payload.customer_selling_price,
            operating_cost_per_unit=op_cost,
            wastage_percent=wastage_pct,
            min_margin_percent=min_margin,
            farmer_existing_price=latest_mp.farmer_existing_price if latest_mp else None,
            customer_existing_price=latest_mp.customer_existing_price if latest_mp else None,
        )

        today_ist = to_business_timezone(utc_now()).date()
        is_current = payload.effective_date <= today_ist
        price = ProductPrice(
            product_id=product.id,
            farmer_purchase_price=payload.farmer_purchase_price,
            customer_selling_price=payload.customer_selling_price,
            reference_mandi_price=payload.reference_mandi_price
            if payload.reference_mandi_price is not None
            else (latest_mp.mandi_wholesale_price if latest_mp else None),
            effective_date=payload.effective_date,
            is_current=is_current,
            approval_status="approved",
            approved_by=actor.user.id,
            approved_at=utc_now(),
            farmer_existing_price=latest_mp.farmer_existing_price if latest_mp else None,
            customer_existing_price=latest_mp.customer_existing_price if latest_mp else None,
            operating_cost_per_unit=op_cost,
            wastage_percent=wastage_pct,
            min_margin_percent=min_margin,
            estimated_cost_per_unit=metrics.estimated_cost_per_unit,
            contribution_per_unit=metrics.contribution_per_unit,
            contribution_margin_percent=metrics.contribution_margin_percent,
            created_by=str(actor.user.id),
        )
        self.repo.add_price(price)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="product_price",
            target_entity_id=price.id,
            action="product_price.updated",
            ip_address=ip_address,
            details={
                "product_id": str(product.id),
                "effective_date": str(payload.effective_date),
            },
        )
        return price

    def import_csv(
        self,
        csv_content: str,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProductCSVImportResponse:
        self.repo.ensure_default_categories()
        reader = csv.DictReader(io.StringIO(csv_content.strip()))
        if not reader.fieldnames:
            raise AppException(
                message="CSV header row is missing.",
                code="INVALID_CSV",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        required_cols = {"name", "hindi_name", "category", "base_unit"}
        missing_cols = required_cols - {c.strip() for c in reader.fieldnames if c}
        if missing_cols:
            raise AppException(
                message=f"CSV is missing required columns: {', '.join(sorted(missing_cols))}",
                code="INVALID_CSV",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        created_count = 0
        skipped_count = 0
        errors: list[ProductCSVErrorItem] = []

        for idx, raw_row in enumerate(reader, start=2):
            row = {k.strip(): (v.strip() if v is not None else "") for k, v in raw_row.items() if k}
            cat = self.repo.get_category_by_name_or_slug(row.get("category", ""))
            if cat is None:
                skipped_count += 1
                errors.append(
                    ProductCSVErrorItem(
                        row=idx, message=f"Unknown category '{row.get('category', '')}'."
                    )
                )
                continue

            alts = [a.strip() for a in row.get("alternative_names", "").split("|") if a.strip()]
            try:
                req = ProductCreateRequest(
                    name=row.get("name", ""),
                    hindi_name=row.get("hindi_name", ""),
                    category_id=cat.id,
                    base_unit=row.get("base_unit") or "kg",  # type: ignore[arg-type]
                    status=row.get("status") or "active",  # type: ignore[arg-type]
                    alternative_names=alts,
                    description=row.get("description") or None,
                )
            except ValidationError as exc:
                skipped_count += 1
                msg = "; ".join(e.get("msg", "Invalid value") for e in exc.errors())
                errors.append(ProductCSVErrorItem(row=idx, message=msg))
                continue

            try:
                product = self.create_product(req, actor, ip_address=ip_address)
                # Optional initial pricing columns in CSV — require pricing.approve
                if row.get("farmer_purchase_price") and row.get("customer_selling_price"):
                    if not actor.has_permission("pricing.approve"):
                        errors.append(
                            ProductCSVErrorItem(
                                row=idx,
                                message=(
                                    "Product created, but initial prices were skipped "
                                    "(pricing.approve permission required)."
                                ),
                            )
                        )
                    else:
                        try:
                            from app.utils.datetime import to_business_timezone

                            f_price = Decimal(row["farmer_purchase_price"])
                            c_price = Decimal(row["customer_selling_price"])
                            self.add_price(
                                product.id,
                                ProductPriceCreateRequest(
                                    farmer_purchase_price=f_price,
                                    customer_selling_price=c_price,
                                    effective_date=to_business_timezone(utc_now()).date(),
                                ),
                                actor,
                                ip_address=ip_address,
                            )
                        except (InvalidOperation, ValidationError):
                            errors.append(
                                ProductCSVErrorItem(
                                    row=idx,
                                    message=(
                                        "Product created, but initial price columns "
                                        "were invalid and skipped."
                                    ),
                                )
                            )
                created_count += 1
            except ConflictException as exc:
                skipped_count += 1
                errors.append(ProductCSVErrorItem(row=idx, message=exc.message))

        return ProductCSVImportResponse(
            created_count=created_count,
            skipped_count=skipped_count,
            errors=errors,
        )
