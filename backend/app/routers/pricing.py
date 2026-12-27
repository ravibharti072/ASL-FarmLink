"""API router for Market Price Management and Pricing Engine (MVP)."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.schemas.common import PaginatedResponse
from app.schemas.pricing import (
    BulkMarketPriceUpsertRequest,
    BulkPricingProposalRequest,
    DailyMarketPriceResponse,
    PriceApprovalActionRequest,
    PricingHistoryItemResponse,
    PricingWorkspaceRowResponse,
    ProductPricingRuleResponse,
    ProductPricingRuleUpsertRequest,
)
from app.schemas.product import ProductPriceResponse
from app.services.authorization_service import AuthenticatedActor
from app.services.pricing_service import PricingService

router = APIRouter(prefix="/pricing", tags=["Pricing & Market Rates"])


@router.get("/workspace", response_model=PaginatedResponse[PricingWorkspaceRowResponse])
def get_pricing_workspace(
    search: str | None = Query(default=None),
    category_id: UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    actor: AuthenticatedActor = Depends(require_permissions("pricing.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[PricingWorkspaceRowResponse]:
    return PricingService(db).get_workspace(
        actor,
        search=search,
        category_id=category_id,
        status_filter=status_filter,
        page=page,
        page_size=page_size,
    )


@router.get("/market-rates", response_model=PaginatedResponse[DailyMarketPriceResponse])
def list_daily_market_rates(
    product_id: UUID | None = Query(default=None),
    price_date: date | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    _: AuthenticatedActor = Depends(require_permissions("pricing.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[DailyMarketPriceResponse]:
    return PricingService(db).list_market_prices(
        product_id=product_id,
        price_date=price_date,
        search=search,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/market-rates/bulk",
    response_model=list[DailyMarketPriceResponse],
    status_code=status.HTTP_201_CREATED,
)
def bulk_upsert_market_rates(
    payload: BulkMarketPriceUpsertRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("pricing.manage")),
    db: Session = Depends(get_db_session),
) -> list[DailyMarketPriceResponse]:
    return PricingService(db).bulk_upsert_market_prices(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.put("/rules/{product_id}", response_model=ProductPricingRuleResponse)
def upsert_pricing_rule(
    product_id: UUID,
    payload: ProductPricingRuleUpsertRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("pricing.manage")),
    db: Session = Depends(get_db_session),
) -> ProductPricingRuleResponse:
    return PricingService(db).upsert_rule(
        product_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.post(
    "/proposals/bulk",
    response_model=list[ProductPriceResponse],
    status_code=status.HTTP_201_CREATED,
)
def submit_bulk_pricing_proposals(
    payload: BulkPricingProposalRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("pricing.manage")),
    db: Session = Depends(get_db_session),
) -> list[ProductPriceResponse]:
    return PricingService(db).submit_bulk_proposals(
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/prices/{price_id}/decision", response_model=ProductPriceResponse)
def decide_pricing_proposal(
    price_id: UUID,
    payload: PriceApprovalActionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("pricing.approve")),
    db: Session = Depends(get_db_session),
) -> ProductPriceResponse:
    return PricingService(db).decide_price(
        price_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/history", response_model=PaginatedResponse[PricingHistoryItemResponse])
def list_pricing_history(
    product_id: UUID | None = Query(default=None),
    approval_status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    actor: AuthenticatedActor = Depends(require_permissions("pricing.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[PricingHistoryItemResponse]:
    return PricingService(db).list_history(
        actor,
        product_id=product_id,
        approval_status=approval_status,
        search=search,
        page=page,
        page_size=page_size,
    )
