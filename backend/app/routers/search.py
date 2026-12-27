"""Global search endpoint across authorized operational entities."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.dependencies.auth import require_authenticated_actor
from app.dependencies.db import get_db_session
from app.repositories.customer_repo import CustomerRepository
from app.repositories.farmer_repo import FarmerRepository
from app.repositories.product_repo import ProductRepository
from app.schemas.farmer import GlobalSearchHit
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService

router = APIRouter(tags=["Global Search"])


@router.get("/search", response_model=list[GlobalSearchHit])
def global_search(
    q: str = Query(min_length=1, max_length=100),
    actor: AuthenticatedActor = Depends(require_authenticated_actor),
    db: Session = Depends(get_db_session),
) -> list[GlobalSearchHit]:
    """Search authorized entities (Farmers, Customers, Products)."""
    hits: list[GlobalSearchHit] = []
    is_internal = AuthorizationPolicyService.is_internal_actor(actor)
    has_company_scope = AuthorizationPolicyService.has_company_scope(actor)

    if is_internal and actor.has_permission("farmers.read"):
        scoped_farmers = (
            None if has_company_scope else AuthorizationPolicyService.get_scoped_farmer_ids(actor)
        )
        farmers = FarmerRepository(db).search_global(q, limit=5, scoped_ids=scoped_farmers)
        for f in farmers:
            hits.append(
                GlobalSearchHit(
                    entity_type="farmer",
                    id=f.id,
                    title=f"{f.full_name} ({f.farmer_code})",
                    subtitle=f"{f.village}, {f.district} · {f.mobile_number}",
                    href=f"/admin/farmers/{f.id}",
                )
            )
    if is_internal and actor.has_permission("customers.read"):
        scoped_customers = (
            None if has_company_scope else AuthorizationPolicyService.get_scoped_customer_ids(actor)
        )
        customers = CustomerRepository(db).search_global(q, limit=5, scoped_ids=scoped_customers)
        for c in customers:
            hits.append(
                GlobalSearchHit(
                    entity_type="customer",
                    id=c.id,
                    title=f"{c.business_name} ({c.customer_code})",
                    subtitle=f"{c.contact_person_name} · {c.mobile_number}",
                    href=f"/admin/customers/{c.id}",
                )
            )
    if actor.has_permission("products.read"):
        products = ProductRepository(db).search_global(q, limit=5)
        for p in products:
            hits.append(
                GlobalSearchHit(
                    entity_type="product",
                    id=p.id,
                    title=f"{p.name} ({p.product_code})",
                    subtitle=f"{p.hindi_name} · Base: {p.base_unit}",
                    href=f"/admin/products/{p.id}" if is_internal else "/customer",
                )
            )
    return hits
