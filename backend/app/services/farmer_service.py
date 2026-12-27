"""Service layer for Farmer Management (MVP) with RBAC, scope, and banking protection."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictException, ForbiddenException, NotFoundException
from app.core.security import normalize_mobile
from app.models.farmer import (
    Farmer,
    FarmerPaymentDetail,
    FarmerProduceAvailability,
    FarmerProduct,
    FarmerStatus,
)
from app.models.product import Product
from app.repositories.farmer_repo import FarmerRepository
from app.repositories.product_repo import ProductRepository
from app.repositories.user_repo import UserRepository
from app.schemas.farmer import (
    FarmerCreateRequest,
    FarmerPaymentDetailInput,
    FarmerPaymentDetailResponse,
    FarmerUpdateRequest,
    ProduceAvailabilityCreateRequest,
    ProduceAvailabilityUpdateRequest,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import (
    AuthenticatedActor,
    AuthorizationPolicyService,
)


def mask_bank_account(account_number: str | None) -> str | None:
    if not account_number:
        return None
    cleaned = account_number.strip()
    if len(cleaned) <= 4:
        return "****"
    return f"{'*' * (len(cleaned) - 4)}{cleaned[-4:]}"


class FarmerService:
    """Business logic for farmer onboarding, produce availability, and payment details."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = FarmerRepository(db)
        self.user_repo = UserRepository(db)
        self.audit = AuditService(db)

    def _upsert_payment(
        self, farmer: Farmer, payload: FarmerPaymentDetailInput
    ) -> FarmerPaymentDetail:
        detail = farmer.payment_detail
        if detail is None:
            detail = FarmerPaymentDetail(farmer_id=farmer.id)
            self.db.add(detail)
            farmer.payment_detail = detail
        if payload.account_holder_name is not None:
            detail.account_holder_name = payload.account_holder_name.strip() or None
        if payload.bank_account_number is not None:
            detail.bank_account_number = payload.bank_account_number.strip() or None
        if payload.ifsc_code is not None:
            detail.ifsc_code = payload.ifsc_code.strip().upper() or None
        if payload.upi_id is not None:
            detail.upi_id = payload.upi_id.strip() or None
        if payload.preferred_payment_method is not None:
            detail.preferred_payment_method = payload.preferred_payment_method
        self.db.flush()
        return detail

    def serialize_payment_detail(
        self, detail: FarmerPaymentDetail | None, actor: AuthenticatedActor
    ) -> FarmerPaymentDetailResponse | None:
        if detail is None:
            return None
        is_internal = actor.is_super_admin or actor.user.account_category in {
            "platform_admin",
            "internal_staff",
        }
        can_view_unmasked = is_internal and (
            actor.has_permission("finance.read") or actor.has_permission("finance.manage")
        )
        return FarmerPaymentDetailResponse(
            account_holder_name=detail.account_holder_name,
            bank_account_number_masked=mask_bank_account(detail.bank_account_number),
            bank_account_number=detail.bank_account_number if can_view_unmasked else None,
            ifsc_code=detail.ifsc_code if can_view_unmasked else None,
            upi_id=detail.upi_id if can_view_unmasked else None,
            preferred_payment_method=detail.preferred_payment_method,
        )

    def create_farmer(
        self,
        payload: FarmerCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Farmer:
        norm_mobile = normalize_mobile(payload.mobile_number) or payload.mobile_number.strip()
        if self.repo.get_by_mobile(norm_mobile) is not None:
            raise ConflictException(
                message="A farmer with this mobile number is already registered."
            )

        if payload.linked_user_id is not None:
            linked_user = self.user_repo.get_by_id(payload.linked_user_id)
            if linked_user is None:
                raise NotFoundException(message="Linked portal user account not found.")
            if linked_user.account_category != "farmer":
                raise ConflictException(
                    message="Linked portal user account must have the 'farmer' account category."
                )

        farmer = Farmer(
            farmer_code=self.repo.generate_next_code(),
            full_name=payload.full_name.strip(),
            mobile_number=norm_mobile,
            alternate_mobile_number=normalize_mobile(payload.alternate_mobile_number),
            village=payload.village.strip(),
            district=payload.district.strip(),
            pickup_address=payload.pickup_address.strip(),
            preferred_communication=payload.preferred_communication,
            preferred_language=payload.preferred_language,
            status=payload.status,
            notes=payload.notes.strip() if payload.notes else None,
            linked_user_id=payload.linked_user_id,
            created_by=actor.user.id,
        )
        self.repo.create(farmer)

        if payload.payment_detail is not None:
            self._upsert_payment(farmer, payload.payment_detail)

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer",
            target_entity_id=farmer.id,
            action="farmer.created",
            ip_address=ip_address,
            details={"farmer_code": farmer.farmer_code, "district": farmer.district},
        )
        return self.repo.get_by_id(farmer.id) or farmer

    def get_farmer(self, farmer_id: UUID, actor: AuthenticatedActor) -> Farmer:
        AuthorizationPolicyService.assert_can_access_farmer(actor, str(farmer_id))
        farmer = self.repo.get_by_id(farmer_id)
        if farmer is None:
            raise NotFoundException(message="Farmer not found.")
        return farmer

    def update_farmer(
        self,
        farmer_id: UUID,
        payload: FarmerUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Farmer:
        AuthorizationPolicyService.assert_can_access_farmer(actor, str(farmer_id))
        farmer = self.repo.get_by_id(farmer_id)
        if farmer is None:
            raise NotFoundException(message="Farmer not found.")

        if payload.mobile_number is not None:
            norm_mobile = normalize_mobile(payload.mobile_number) or payload.mobile_number.strip()
            existing = self.repo.get_by_mobile(norm_mobile)
            if existing is not None and existing.id != farmer.id:
                raise ConflictException(
                    message="Another farmer already uses this mobile number."
                )
            farmer.mobile_number = norm_mobile

        if payload.full_name is not None:
            farmer.full_name = payload.full_name.strip()
        if payload.alternate_mobile_number is not None:
            farmer.alternate_mobile_number = normalize_mobile(payload.alternate_mobile_number)
        if payload.village is not None:
            farmer.village = payload.village.strip()
        if payload.district is not None:
            farmer.district = payload.district.strip()
        if payload.pickup_address is not None:
            farmer.pickup_address = payload.pickup_address.strip()
        if payload.preferred_communication is not None:
            farmer.preferred_communication = payload.preferred_communication
        if payload.preferred_language is not None:
            farmer.preferred_language = payload.preferred_language
        if payload.status is not None:
            farmer.status = payload.status
        if payload.notes is not None:
            farmer.notes = payload.notes.strip() or None
        if payload.linked_user_id is not None:
            linked_user = self.user_repo.get_by_id(payload.linked_user_id)
            if linked_user is None:
                raise NotFoundException(message="Linked portal user account not found.")
            if linked_user.account_category != "farmer":
                raise ConflictException(
                    message="Linked portal user account must have the 'farmer' account category."
                )
            farmer.linked_user_id = payload.linked_user_id

        if payload.payment_detail is not None:
            if not actor.has_permission("finance.manage"):
                raise ForbiddenException(
                    message="finance.manage permission is required to modify farmer bank details."
                )
            self._upsert_payment(farmer, payload.payment_detail)

        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer",
            target_entity_id=farmer.id,
            action="farmer.updated",
            ip_address=ip_address,
            details={
                "farmer_code": farmer.farmer_code,
                "payment_detail_updated": payload.payment_detail is not None,
            },
        )
        return self.repo.get_by_id(farmer.id) or farmer

    def set_status(
        self,
        farmer_id: UUID,
        new_status: FarmerStatus,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> Farmer:
        AuthorizationPolicyService.assert_can_access_farmer(actor, str(farmer_id))
        farmer = self.repo.get_by_id(farmer_id)
        if farmer is None:
            raise NotFoundException(message="Farmer not found.")
        farmer.status = new_status.value
        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer",
            target_entity_id=farmer.id,
            action=f"farmer.{new_status.value}",
            ip_address=ip_address,
            details={"farmer_code": farmer.farmer_code},
        )
        return farmer

    def add_availability(
        self,
        farmer_id: UUID,
        payload: ProduceAvailabilityCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> FarmerProduceAvailability:
        AuthorizationPolicyService.assert_can_access_farmer(actor, str(farmer_id))
        farmer = self.repo.get_by_id(farmer_id)
        if farmer is None:
            raise NotFoundException(message="Farmer not found.")

        product_repo = ProductRepository(self.db)
        resolved_product_id = payload.product_id
        resolved_product_name = payload.product_name.strip()
        if resolved_product_id is not None:
            prod = product_repo.get_by_id(resolved_product_id)
            if prod is None:
                raise NotFoundException(message="Referenced product not found.")
            resolved_product_name = prod.name
        else:
            matched = product_repo.find_by_any_name(resolved_product_name)
            if matched is not None:
                resolved_product_id = matched.id

        item = FarmerProduceAvailability(
            farmer_id=farmer.id,
            product_id=resolved_product_id,
            product_name=resolved_product_name,
            available_quantity=payload.available_quantity,
            unit=payload.unit,
            expected_purchase_price=payload.expected_purchase_price,
            availability_date=payload.availability_date,
            notes=payload.notes.strip() if payload.notes else None,
            created_by=actor.user.id,
        )
        self.repo.add_availability(item)
        if resolved_product_id is not None:
            self.repo.ensure_supplied_product(
                farmer.id, resolved_product_id, created_by=actor.user.id
            )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer_produce_availability",
            target_entity_id=item.id,
            action="farmer_availability.created",
            ip_address=ip_address,
            details={"farmer_id": str(farmer.id), "product_name": item.product_name},
        )
        return item

    def update_availability(
        self,
        farmer_id: UUID,
        availability_id: UUID,
        payload: ProduceAvailabilityUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> FarmerProduceAvailability:
        AuthorizationPolicyService.assert_can_access_farmer(actor, str(farmer_id))
        item = self.repo.get_availability_by_id(farmer_id, availability_id)
        if item is None:
            raise NotFoundException(message="Produce availability record not found.")

        product_repo = ProductRepository(self.db)
        if payload.product_id is not None:
            prod = product_repo.get_by_id(payload.product_id)
            if prod is None:
                raise NotFoundException(message="Referenced product not found.")
            item.product_id = prod.id
            if payload.product_name is None:
                item.product_name = prod.name
        if payload.product_name is not None:
            item.product_name = payload.product_name.strip()
            if payload.product_id is None:
                matched = product_repo.find_by_any_name(item.product_name)
                item.product_id = matched.id if matched is not None else None
        if payload.available_quantity is not None:
            item.available_quantity = payload.available_quantity
        if payload.unit is not None:
            item.unit = payload.unit
        if payload.expected_purchase_price is not None:
            item.expected_purchase_price = payload.expected_purchase_price
        if payload.availability_date is not None:
            item.availability_date = payload.availability_date
        if payload.notes is not None:
            item.notes = payload.notes.strip() or None
        self.db.flush()
        if item.product_id is not None:
            self.repo.ensure_supplied_product(
                farmer_id, item.product_id, created_by=actor.user.id
            )

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer_produce_availability",
            target_entity_id=item.id,
            action="farmer_availability.updated",
            ip_address=ip_address,
            details={"farmer_id": str(farmer_id), "product_name": item.product_name},
        )
        return item

    def delete_availability(
        self,
        farmer_id: UUID,
        availability_id: UUID,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> None:
        AuthorizationPolicyService.assert_can_access_farmer(actor, str(farmer_id))
        item = self.repo.get_availability_by_id(farmer_id, availability_id)
        if item is None:
            raise NotFoundException(message="Produce availability record not found.")
        self.repo.delete_availability(item)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer_produce_availability",
            target_entity_id=availability_id,
            action="farmer_availability.deleted",
            ip_address=ip_address,
            details={"farmer_id": str(farmer_id)},
        )

    def list_supplied_products(
        self, farmer_id: UUID, actor: AuthenticatedActor
    ) -> list[tuple[FarmerProduct, Product]]:
        self.get_farmer(farmer_id, actor)
        return self.repo.list_supplied_products(farmer_id)

    def add_supplied_product(
        self,
        farmer_id: UUID,
        product_id: UUID,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> tuple[FarmerProduct, Product]:
        self.get_farmer(farmer_id, actor)
        product_repo = ProductRepository(self.db)
        product = product_repo.get_by_id(product_id)
        if product is None:
            raise NotFoundException(message="Product not found.")
        link = self.repo.ensure_supplied_product(
            farmer_id, product.id, created_by=actor.user.id
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer_product",
            target_entity_id=link.id,
            action="farmer_product.attached",
            ip_address=ip_address,
            details={
                "farmer_id": str(farmer_id),
                "product_id": str(product.id),
                "product_name": product.name,
            },
        )
        return link, product

    def sync_supplied_products(
        self,
        farmer_id: UUID,
        product_ids: list[UUID],
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> list[tuple[FarmerProduct, Product]]:
        self.get_farmer(farmer_id, actor)
        unique_ids = list(dict.fromkeys(product_ids))
        product_repo = ProductRepository(self.db)
        for pid in unique_ids:
            if product_repo.get_by_id(pid) is None:
                raise NotFoundException(message=f"Product {pid} not found.")
        rows = self.repo.sync_supplied_products(
            farmer_id, unique_ids, created_by=actor.user.id
        )
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer",
            target_entity_id=farmer_id,
            action="farmer_products.synced",
            ip_address=ip_address,
            details={"product_count": len(unique_ids)},
        )
        return rows

    def remove_supplied_product(
        self,
        farmer_id: UUID,
        product_id: UUID,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> None:
        self.get_farmer(farmer_id, actor)
        removed = self.repo.remove_supplied_product(farmer_id, product_id)
        if not removed:
            raise NotFoundException(message="Product is not attached to this farmer.")
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer",
            target_entity_id=farmer_id,
            action="farmer_product.detached",
            ip_address=ip_address,
            details={"product_id": str(product_id)},
        )
