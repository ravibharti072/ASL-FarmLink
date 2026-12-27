"""Product Catalogue (MVP), Categories, Unit Conversion, and Basic Pricing endpoints."""

import math
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundException
from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.models.product import Product, ProductStatus
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.product import (
    ProductCategoryCreateRequest,
    ProductCategoryResponse,
    ProductCategoryUpdateRequest,
    ProductCreateRequest,
    ProductCSVImportRequest,
    ProductCSVImportResponse,
    ProductDetailResponse,
    ProductListItemResponse,
    ProductPriceCreateRequest,
    ProductPriceResponse,
    ProductUpdateRequest,
    UnitConversionRequest,
    UnitConversionResponse,
)
from app.services.authorization_service import AuthenticatedActor
from app.services.product_service import ProductService
from app.utils.pricing import resolve_current_approved_price
from app.utils.units import convert_quantity

router = APIRouter(tags=["Products (MVP)"])


def _to_detail(
    product: Product, service: ProductService, actor: AuthenticatedActor
) -> ProductDetailResponse:
    show_internal = service.can_view_internal_prices(actor)
    visible_prices = (
        product.prices
        if show_internal
        else [p for p in product.prices if p.approval_status == "approved"]
    )
    sorted_prices = sorted(
        visible_prices,
        key=lambda p: (p.effective_date, p.created_at),
        reverse=True,
    )
    current = resolve_current_approved_price(visible_prices)
    return ProductDetailResponse(
        id=product.id,
        product_code=product.product_code,
        name=product.name,
        hindi_name=product.hindi_name,
        category_id=product.category_id,
        category_name=product.category.name,
        base_unit=product.base_unit,
        status=product.status,
        image_url=product.image_url,
        alternative_names=list(product.alternative_names or []),
        description=product.description,
        crate_to_base_factor=product.crate_to_base_factor,
        bunch_to_base_factor=product.bunch_to_base_factor,
        current_price=service.serialize_price(current, actor) if current else None,
        price_history=[service.serialize_price(p, actor) for p in sorted_prices],
        created_at=product.created_at,
        updated_at=product.updated_at,
    )


@router.get("/product-categories", response_model=list[ProductCategoryResponse])
def list_categories(
    active_only: bool = Query(default=False),
    _: AuthenticatedActor = Depends(require_permissions("products.read")),
    db: Session = Depends(get_db_session),
) -> list[ProductCategoryResponse]:
    cats = ProductService(db).repo.list_categories(active_only=active_only)
    return [
        ProductCategoryResponse(
            id=c.id,
            name=c.name,
            slug=c.slug,
            description=c.description,
            is_active=c.is_active,
            created_at=c.created_at,
        )
        for c in cats
    ]


@router.post(
    "/product-categories",
    response_model=ProductCategoryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_category(
    payload: ProductCategoryCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> ProductCategoryResponse:
    c = ProductService(db).create_category(
        payload, actor, ip_address=request.client.host if request.client else None
    )
    return ProductCategoryResponse(
        id=c.id,
        name=c.name,
        slug=c.slug,
        description=c.description,
        is_active=c.is_active,
        created_at=c.created_at,
    )


@router.patch("/product-categories/{category_id}", response_model=ProductCategoryResponse)
def update_category(
    category_id: UUID,
    payload: ProductCategoryUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> ProductCategoryResponse:
    c = ProductService(db).update_category(
        category_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return ProductCategoryResponse(
        id=c.id,
        name=c.name,
        slug=c.slug,
        description=c.description,
        is_active=c.is_active,
        created_at=c.created_at,
    )


@router.get("/products", response_model=PaginatedResponse[ProductListItemResponse])
def list_products(
    search: str | None = Query(default=None),
    category_id: UUID | None = Query(default=None),
    product_status: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    actor: AuthenticatedActor = Depends(require_permissions("products.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[ProductListItemResponse]:
    service = ProductService(db)
    offset = (page - 1) * page_size
    rows, total = service.repo.list_products(
        search=search,
        category_id=category_id,
        status=product_status,
        offset=offset,
        limit=page_size,
    )
    show_internal = service.can_view_internal_prices(actor)
    items: list[ProductListItemResponse] = []
    for p in rows:
        visible_prices = (
            p.prices
            if show_internal
            else [pr for pr in p.prices if pr.approval_status == "approved"]
        )
        current = resolve_current_approved_price(visible_prices)
        items.append(
            ProductListItemResponse(
                id=p.id,
                product_code=p.product_code,
                name=p.name,
                hindi_name=p.hindi_name,
                category_id=p.category_id,
                category_name=p.category.name,
                base_unit=p.base_unit,
                status=p.status,
                image_url=p.image_url,
                alternative_names=list(p.alternative_names or []),
                current_selling_price=current.customer_selling_price if current else None,
                current_purchase_price=(
                    current.farmer_purchase_price if (current and show_internal) else None
                ),
                created_at=p.created_at,
            )
        )
    return PaginatedResponse(
        data=items,
        meta=PaginatedMeta(
            page=page,
            page_size=page_size,
            total_items=total,
            total_pages=max(1, math.ceil(total / page_size)),
        ),
    )


@router.post("/products", response_model=ProductDetailResponse, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> ProductDetailResponse:
    service = ProductService(db)
    product = service.create_product(
        payload, actor, ip_address=request.client.host if request.client else None
    )
    return _to_detail(product, service, actor)


@router.post("/products/import-csv", response_model=ProductCSVImportResponse)
def import_products_csv(
    payload: ProductCSVImportRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> ProductCSVImportResponse:
    return ProductService(db).import_csv(
        payload.csv_content,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/products/convert-unit", response_model=UnitConversionResponse)
def convert_product_unit(
    payload: UnitConversionRequest,
    _: AuthenticatedActor = Depends(require_permissions("products.read")),
    db: Session = Depends(get_db_session),
) -> UnitConversionResponse:
    base_unit = "kg"
    crate_factor = None
    bunch_factor = None
    if payload.product_id is not None:
        product = ProductService(db).repo.get_by_id(payload.product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        base_unit = product.base_unit
        crate_factor = product.crate_to_base_factor
        bunch_factor = product.bunch_to_base_factor

    converted = convert_quantity(
        quantity=payload.quantity,
        from_unit=payload.from_unit,
        to_unit=payload.to_unit,
        base_unit=base_unit,
        crate_to_base_factor=crate_factor,
        bunch_to_base_factor=bunch_factor,
    )
    return UnitConversionResponse(
        quantity=payload.quantity,
        from_unit=payload.from_unit,
        converted_quantity=converted,
        to_unit=payload.to_unit,
    )


@router.get("/products/{product_id}", response_model=ProductDetailResponse)
def get_product(
    product_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("products.read")),
    db: Session = Depends(get_db_session),
) -> ProductDetailResponse:
    service = ProductService(db)
    product = service.repo.get_by_id(product_id)
    if product is None:
        raise NotFoundException(message="Product not found.")
    return _to_detail(product, service, actor)


@router.patch("/products/{product_id}", response_model=ProductDetailResponse)
def update_product(
    product_id: UUID,
    payload: ProductUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> ProductDetailResponse:
    service = ProductService(db)
    product = service.update_product(
        product_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail(product, service, actor)


@router.post("/products/{product_id}/activate", response_model=ProductDetailResponse)
def activate_product(
    product_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> ProductDetailResponse:
    service = ProductService(db)
    product = service.set_status(
        product_id,
        ProductStatus.ACTIVE,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail(product, service, actor)


@router.post("/products/{product_id}/deactivate", response_model=ProductDetailResponse)
def deactivate_product(
    product_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> ProductDetailResponse:
    service = ProductService(db)
    product = service.set_status(
        product_id,
        ProductStatus.INACTIVE,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail(product, service, actor)


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(
    product_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("products.manage")),
    db: Session = Depends(get_db_session),
) -> None:
    ProductService(db).delete_product(
        product_id,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/products/{product_id}/prices", response_model=list[ProductPriceResponse])
def list_product_prices(
    product_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("products.read")),
    db: Session = Depends(get_db_session),
) -> list[ProductPriceResponse]:
    service = ProductService(db)
    if service.repo.get_by_id(product_id) is None:
        raise NotFoundException(message="Product not found.")
    prices = service.repo.list_prices(product_id)
    if not service.can_view_internal_prices(actor):
        prices = [p for p in prices if p.approval_status == "approved"]
    return [service.serialize_price(p, actor) for p in prices]


@router.post(
    "/products/{product_id}/prices",
    response_model=ProductPriceResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_product_price(
    product_id: UUID,
    payload: ProductPriceCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("pricing.approve")),
    db: Session = Depends(get_db_session),
) -> ProductPriceResponse:
    service = ProductService(db)
    price = service.add_price(
        product_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return service.serialize_price(price, actor)
