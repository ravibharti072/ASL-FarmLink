"""Customer Management (MVP) API endpoints."""

import math
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import normalize_mobile
from app.dependencies.auth import (
    require_authenticated_actor,
    require_permissions,
    require_recent_auth,
)
from app.dependencies.db import get_db_session
from app.models.customer import Customer, CustomerStatus
from app.repositories.user_repo import UserRepository
from app.schemas.common import PaginatedMeta, PaginatedResponse
from app.schemas.customer import (
    CustomerAccountProvisionRequest,
    CustomerAccountResetResponse,
    CustomerCreateRequest,
    CustomerCSVImportRequest,
    CustomerCSVImportResponse,
    CustomerDetailResponse,
    CustomerListItemResponse,
    CustomerUpdateRequest,
    DuplicateCustomerMatch,
)
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.customer_service import CustomerService

router = APIRouter(prefix="/customers", tags=["Customers (MVP)"])


def _to_detail_response(customer: Customer, db: Session) -> CustomerDetailResponse:
    linked_status: str | None = None
    if customer.linked_user_id is not None:
        user = UserRepository(db).get_by_id(customer.linked_user_id)
        linked_status = user.status if user else None
    return CustomerDetailResponse(
        id=customer.id,
        customer_code=customer.customer_code,
        business_name=customer.business_name,
        contact_person_name=customer.contact_person_name,
        mobile_number=customer.mobile_number,
        alternate_mobile_number=customer.alternate_mobile_number,
        email=customer.email,
        customer_type=customer.customer_type,
        delivery_address=customer.delivery_address,
        gps_location=customer.gps_location,
        gstin=customer.gstin,
        preferred_ordering_method=customer.preferred_ordering_method,
        status=customer.status,
        notes=customer.notes,
        preferred_delivery_time=customer.preferred_delivery_time,
        delivery_instructions=customer.delivery_instructions,
        preferred_payment_method=customer.preferred_payment_method,
        payment_terms=customer.payment_terms,
        credit_limit=customer.credit_limit,
        payment_due_days=customer.payment_due_days,
        linked_user_id=customer.linked_user_id,
        linked_user_status=linked_status,
        created_at=customer.created_at,
        updated_at=customer.updated_at,
    )


@router.get("/duplicates", response_model=list[DuplicateCustomerMatch])
def check_duplicate_customers(
    mobile_number: str | None = Query(default=None),
    business_name: str | None = Query(default=None),
    gstin: str | None = Query(default=None),
    exclude_id: UUID | None = Query(default=None),
    actor: AuthenticatedActor = Depends(require_permissions("customers.read")),
    db: Session = Depends(get_db_session),
) -> list[DuplicateCustomerMatch]:
    norm_mobile = normalize_mobile(mobile_number) if mobile_number else None
    matches = CustomerService(db).repo.find_potential_duplicates(
        mobile_number=norm_mobile,
        business_name=business_name,
        gstin=gstin,
        exclude_id=exclude_id,
    )
    if not AuthorizationPolicyService.has_company_scope(actor):
        allowed = AuthorizationPolicyService.get_scoped_customer_ids(actor)
        matches = [(c, r) for c, r in matches if c.id in allowed]
    return [
        DuplicateCustomerMatch(
            id=c.id,
            customer_code=c.customer_code,
            business_name=c.business_name,
            mobile_number=c.mobile_number,
            gstin=c.gstin,
            match_reason=reason,
        )
        for c, reason in matches
    ]


@router.get("", response_model=PaginatedResponse[CustomerListItemResponse])
def list_customers(
    search: str | None = Query(default=None),
    customer_type: str | None = Query(default=None),
    customer_status: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    actor: AuthenticatedActor = Depends(require_permissions("customers.read")),
    db: Session = Depends(get_db_session),
) -> PaginatedResponse[CustomerListItemResponse]:
    offset = (page - 1) * page_size
    scoped_ids = (
        None
        if AuthorizationPolicyService.has_company_scope(actor)
        else AuthorizationPolicyService.get_scoped_customer_ids(actor)
    )
    rows, total = CustomerService(db).repo.list_customers(
        search=search,
        customer_type=customer_type,
        status=customer_status,
        scoped_ids=scoped_ids,
        offset=offset,
        limit=page_size,
    )
    return PaginatedResponse(
        data=[
            CustomerListItemResponse(
                id=c.id,
                customer_code=c.customer_code,
                business_name=c.business_name,
                contact_person_name=c.contact_person_name,
                mobile_number=c.mobile_number,
                email=c.email,
                customer_type=c.customer_type,
                preferred_ordering_method=c.preferred_ordering_method,
                payment_terms=c.payment_terms,
                status=c.status,
                linked_user_id=c.linked_user_id,
                created_at=c.created_at,
            )
            for c in rows
        ],
        meta=PaginatedMeta(
            page=page,
            page_size=page_size,
            total_items=total,
            total_pages=max(1, math.ceil(total / page_size)),
        ),
    )


@router.post("", response_model=CustomerDetailResponse, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.create")),
    db: Session = Depends(get_db_session),
) -> CustomerDetailResponse:
    customer = CustomerService(db).create_customer(
        payload, actor, ip_address=request.client.host if request.client else None
    )
    return _to_detail_response(customer, db)


@router.post("/import-csv", response_model=CustomerCSVImportResponse)
def import_customers_csv(
    payload: CustomerCSVImportRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.create")),
    db: Session = Depends(get_db_session),
) -> CustomerCSVImportResponse:
    return CustomerService(db).import_csv(
        payload.csv_content,
        actor,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/{customer_id}", response_model=CustomerDetailResponse)
def get_customer(
    customer_id: UUID,
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> CustomerDetailResponse:
    customer = CustomerService(db).get_customer(customer_id, actor)
    return _to_detail_response(customer, db)


@router.patch("/{customer_id}", response_model=CustomerDetailResponse)
def update_customer(
    customer_id: UUID,
    payload: CustomerUpdateRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.update")),
    db: Session = Depends(get_db_session),
) -> CustomerDetailResponse:
    customer = CustomerService(db).update_customer(
        customer_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail_response(customer, db)


@router.post("/{customer_id}/activate", response_model=CustomerDetailResponse)
def activate_customer(
    customer_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.update")),
    db: Session = Depends(get_db_session),
) -> CustomerDetailResponse:
    customer = CustomerService(db).set_status(
        customer_id,
        CustomerStatus.ACTIVE,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail_response(customer, db)


@router.post("/{customer_id}/deactivate", response_model=CustomerDetailResponse)
def deactivate_customer(
    customer_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.update")),
    db: Session = Depends(get_db_session),
) -> CustomerDetailResponse:
    customer = CustomerService(db).set_status(
        customer_id,
        CustomerStatus.INACTIVE,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail_response(customer, db)


@router.post("/{customer_id}/account", response_model=CustomerDetailResponse)
def provision_customer_account(
    customer_id: UUID,
    payload: CustomerAccountProvisionRequest,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.update")),
    db: Session = Depends(get_db_session),
) -> CustomerDetailResponse:
    customer = CustomerService(db).provision_portal_account(
        customer_id,
        payload,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return _to_detail_response(customer, db)


@router.post("/{customer_id}/account/activate")
def activate_customer_account(
    customer_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.update")),
    db: Session = Depends(get_db_session),
) -> dict[str, str]:
    CustomerService(db).set_portal_account_active(
        customer_id,
        True,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "Customer portal account activated."}


@router.post("/{customer_id}/account/deactivate")
def deactivate_customer_account(
    customer_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.update")),
    db: Session = Depends(get_db_session),
) -> dict[str, str]:
    CustomerService(db).set_portal_account_active(
        customer_id,
        False,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "Customer portal account deactivated."}


@router.post(
    "/{customer_id}/account/reset-password",
    response_model=CustomerAccountResetResponse,
)
def reset_customer_account_password(
    customer_id: UUID,
    request: Request,
    actor: AuthenticatedActor = Depends(require_permissions("customers.update")),
    _recent: AuthenticatedActor = Depends(require_recent_auth),
    db: Session = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> CustomerAccountResetResponse:
    token = CustomerService(db, settings=settings).initiate_portal_password_reset(
        customer_id,
        actor,
        ip_address=request.client.host if request.client else None,
    )
    return_token = not settings.is_production or (
        actor.is_super_admin and not settings.NOTIFICATIONS_ENABLED
    )
    return CustomerAccountResetResponse(
        message="Password reset token generated for customer portal account.",
        reset_token=token if return_token else None,
    )
