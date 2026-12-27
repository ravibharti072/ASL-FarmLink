"""Farmer Management (MVP) API endpoints."""

import math
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.dependencies.auth import require_permissions
from app.dependencies.db import get_db_session
from app.models.farmer import Farmer, FarmerStatus
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.farmer import (
    FarmerCreateRequest,
    FarmerDetailResponse,
    FarmerListItemResponse,
    FarmerSummaryResponse,
    FarmerSuppliedProductCreateRequest,
    FarmerSuppliedProductResponse,
    FarmerSuppliedProductsSyncRequest,
    FarmerUpdateRequest,
    ProduceAvailabilityCreateRequest,
    ProduceAvailabilityResponse,
    ProduceAvailabilityUpdateRequest,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.farmer_service import FarmerService

router = APIRouter(prefix="/farmers", tags=["Farmers (MVP)"])


def _to_detail_response(
    farmer: Farmer, service: FarmerService, actor: AuthenticatedActor
) -> FarmerDetailResponse:
    return FarmerDetailResponse(
        id=farmer.id,
        farmer_code=farmer.farmer_code,
        full_name=farmer.full_name,
        mobile_number=farmer.mobile_number,
        alternate_mobile_number=farmer.alternate_mobile_number,
        village=farmer.village,
        district=farmer.district,
        pickup_address=farmer.pickup_address,
        preferred_communication=farmer.preferred_communication,
        preferred_language=farmer.preferred_language,
        status=farmer.status,
        notes=farmer.notes,
        linked_user_id=farmer.linked_user_id,
        payment_detail=service.serialize_payment_detail(farmer.payment_detail, actor),
        produce_availabilities=[
            ProduceAvailabilityResponse(
                id=a.id,
                farmer_id=a.farmer_id,
                product_id=a.product_id,
                product_name=a.product_name,
                available_quantity=a.available_quantity,
                unit=a.unit,
                expected_purchase_price=a.expected_purchase_price,
                availability_date=a.availability_date,
                notes=a.notes,
                created_at=a.created_at,
                updated_at=a.updated_at,
            )
            for a in sorted(
                farmer.produce_availabilities,
                key=lambda x: x.availability_date,
                reverse=True,
            )
        ],
        supplied_products=[
            FarmerSuppliedProductResponse(
                id=link.id,
                farmer_id=link.farmer_id,
                product_id=prod.id,
                product_code=prod.product_code,
                product_name=prod.name,
                hindi_name=prod.hindi_name,
                base_unit=prod.base_unit,
                is_active=link.is_active,
                created_at=link.created_at,
            )
            for link, prod in service.repo.list_supplied_products(farmer.id)
        ],
        created_at=farmer.created_at,
        updated_at=farmer.updated_at,
    )


@router.get("/summary", response_model=FarmerSummaryResponse)
def get_farmer_summary(
    _: AuthenticatedActor = Depends(require_permissions("farmers.read")),
    db: Session = Depends(get_db_session),
) -> FarmerSummaryResponse:
    total, active, inactive, avail_total = FarmerService(db).repo.get_summary_counts()
    return FarmerSummaryResponse(
        total_farmers=total,
        active_farmers=active,
        inactive_farmers=inactive,
        total_availability_listings=avail_total,
    )


@router.get("", response_model=PaginatedResponse[FarmerListItemResponse])
def list_farmers(
    search: str | None = Query(default=None),
    farmer_status: str | None = Query(default=None, alias="status"),
    district: str | None = Query(default=None),
    product_id: UUID | None = Query(default=None),
    product_ids: list[UUID] | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    actor: AuthenticatedActor = Depends(require_permissions("farmers.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[FarmerListItemResponse]:
    offset = (page - 1) * page_size
    scoped_ids = (
        None
        if AuthorizationPolicyService.has_company_scope(actor)
        else AuthorizationPolicyService.get_scoped_farmer_ids(actor)
    )
    resolved_product_ids: list[UUID] = []
    if product_id is not None:
        resolved_product_ids.append(product_id)
    if product_ids:
        resolved_product_ids.extend(product_ids)

    rows, total = FarmerService(db).repo.list_farmers(
        search=search,
        status=farmer_status,
        district=district,
        product_ids=resolved_product_ids or None,
        scoped_ids=scoped_ids,
        offset=offset,
        limit=page_size,
    )
    items = [
        FarmerListItemResponse(
            id=f.id,
            farmer_code=f.farmer_code,
            full_name=f.full_name,
            mobile_number=f.mobile_number,
            alternate_mobile_number=f.alternate_mobile_number,
            village=f.village,
            district=f.district,
            preferred_communication=f.preferred_communication,
            preferred_language=f.preferred_language,
            status=f.status,
            linked_user_id=f.linked_user_id,
            availability_count=avail_count,
            supplied_product_count=supplied_count,
            created_at=f.created_at,
        )
        for f, avail_count, supplied_count in rows
    ]
    return PaginatedResponse(
        data=items,
        meta=PaginatedMeta(
            page=page,
            page_size=page_size,
            total_items=total,
            total_pages=max(1, math.ceil(total / page_size)),
        ),
    )


@router.post("", response_model=FarmerDetailResponse, status_code=status.HTTP_201_CREATED)
def create_farmer(
    payload: FarmerCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.create")),
    db: Session = Depends(get_db_session),
) -> FarmerDetailResponse:
    service = FarmerService(db)
    farmer = service.create_farmer(
        payload, actor, ip_address=request.client.host if request.client else None
    )
    return _to_detail_response(farmer, service, actor)


@router.get("/{farmer_id}", response_model=FarmerDetailResponse)
def get_farmer(
    farmer_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.read")),
    db: Session = Depends(get_db_session),
) -> FarmerDetailResponse:
    service = FarmerService(db)
    farmer = service.get_farmer(farmer_id, actor)
    return _to_detail_response(farmer, service, actor)


@router.patch("/{farmer_id}", response_model=FarmerDetailResponse)
def update_farmer(
    farmer_id: UUID,
    payload: FarmerUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> FarmerDetailResponse:
    service = FarmerService(db)
    farmer = service.update_farmer(
        farmer_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail_response(farmer, service, actor)


@router.post("/{farmer_id}/activate", response_model=FarmerDetailResponse)
def activate_farmer(
    farmer_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> FarmerDetailResponse:
    service = FarmerService(db)
    farmer = service.set_status(
        farmer_id,
        FarmerStatus.ACTIVE,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail_response(farmer, service, actor)


@router.post("/{farmer_id}/deactivate", response_model=FarmerDetailResponse)
def deactivate_farmer(
    farmer_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> FarmerDetailResponse:
    service = FarmerService(db)
    farmer = service.set_status(
        farmer_id,
        FarmerStatus.INACTIVE,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail_response(farmer, service, actor)


@router.get("/{farmer_id}/availability", response_model=list[ProduceAvailabilityResponse])
def list_farmer_availability(
    farmer_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.read")),
    db: Session = Depends(get_db_session),
) -> list[ProduceAvailabilityResponse]:
    service = FarmerService(db)
    service.get_farmer(farmer_id, actor)
    items = service.repo.list_availability(farmer_id)
    return [
        ProduceAvailabilityResponse(
            id=a.id,
            farmer_id=a.farmer_id,
            product_id=a.product_id,
            product_name=a.product_name,
            available_quantity=a.available_quantity,
            unit=a.unit,
            expected_purchase_price=a.expected_purchase_price,
            availability_date=a.availability_date,
            notes=a.notes,
            created_at=a.created_at,
            updated_at=a.updated_at,
        )
        for a in items
    ]


@router.post(
    "/{farmer_id}/availability",
    response_model=ProduceAvailabilityResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_farmer_availability(
    farmer_id: UUID,
    payload: ProduceAvailabilityCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> ProduceAvailabilityResponse:
    item = FarmerService(db).add_availability(
        farmer_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return ProduceAvailabilityResponse(
        id=item.id,
        farmer_id=item.farmer_id,
        product_id=item.product_id,
        product_name=item.product_name,
        available_quantity=item.available_quantity,
        unit=item.unit,
        expected_purchase_price=item.expected_purchase_price,
        availability_date=item.availability_date,
        notes=item.notes,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


@router.patch(
    "/{farmer_id}/availability/{availability_id}",
    response_model=ProduceAvailabilityResponse,
)
def update_farmer_availability(
    farmer_id: UUID,
    availability_id: UUID,
    payload: ProduceAvailabilityUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> ProduceAvailabilityResponse:
    item = FarmerService(db).update_availability(
        farmer_id,
        availability_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return ProduceAvailabilityResponse(
        id=item.id,
        farmer_id=item.farmer_id,
        product_id=item.product_id,
        product_name=item.product_name,
        available_quantity=item.available_quantity,
        unit=item.unit,
        expected_purchase_price=item.expected_purchase_price,
        availability_date=item.availability_date,
        notes=item.notes,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


@router.delete(
    "/{farmer_id}/availability/{availability_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_farmer_availability(
    farmer_id: UUID,
    availability_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> None:
    FarmerService(db).delete_availability(
        farmer_id,
        availability_id,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/{farmer_id}/products", response_model=list[FarmerSuppliedProductResponse])
def list_farmer_supplied_products(
    farmer_id: UUID,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.read")),
    db: Session = Depends(get_db_session),
) -> list[FarmerSuppliedProductResponse]:
    rows = FarmerService(db).list_supplied_products(farmer_id, actor)
    return [
        FarmerSuppliedProductResponse(
            id=link.id,
            farmer_id=link.farmer_id,
            product_id=prod.id,
            product_code=prod.product_code,
            product_name=prod.name,
            hindi_name=prod.hindi_name,
            base_unit=prod.base_unit,
            is_active=link.is_active,
            created_at=link.created_at,
        )
        for link, prod in rows
    ]


@router.put("/{farmer_id}/products", response_model=list[FarmerSuppliedProductResponse])
def sync_farmer_supplied_products(
    farmer_id: UUID,
    payload: FarmerSuppliedProductsSyncRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> list[FarmerSuppliedProductResponse]:
    rows = FarmerService(db).sync_supplied_products(
        farmer_id,
        payload.product_ids,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return [
        FarmerSuppliedProductResponse(
            id=link.id,
            farmer_id=link.farmer_id,
            product_id=prod.id,
            product_code=prod.product_code,
            product_name=prod.name,
            hindi_name=prod.hindi_name,
            base_unit=prod.base_unit,
            is_active=link.is_active,
            created_at=link.created_at,
        )
        for link, prod in rows
    ]


@router.post(
    "/{farmer_id}/products",
    response_model=FarmerSuppliedProductResponse,
    status_code=status.HTTP_201_CREATED,
)
def attach_farmer_supplied_product(
    farmer_id: UUID,
    payload: FarmerSuppliedProductCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> FarmerSuppliedProductResponse:
    link, prod = FarmerService(db).add_supplied_product(
        farmer_id,
        payload.product_id,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return FarmerSuppliedProductResponse(
        id=link.id,
        farmer_id=link.farmer_id,
        product_id=prod.id,
        product_code=prod.product_code,
        product_name=prod.name,
        hindi_name=prod.hindi_name,
        base_unit=prod.base_unit,
        is_active=link.is_active,
        created_at=link.created_at,
    )


@router.delete(
    "/{farmer_id}/products/{product_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def detach_farmer_supplied_product(
    farmer_id: UUID,
    product_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("farmers.update")),
    db: Session = Depends(get_db_session),
) -> None:
    FarmerService(db).remove_supplied_product(
        farmer_id,
        product_id,
        actor,
        ip_address=request.client.host if request.client else None,
    )
