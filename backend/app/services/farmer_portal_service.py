"""Service layer for Farmer Portal (MVP): own profile, purchase orders, and availability."""

from uuid import UUID

from sqlalchemy import desc, select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import (
    AppException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from app.core.security import UserRole, hash_password, validate_password_strength
from app.models.farmer import Farmer, FarmerProduceAvailability, FarmerStatus
from app.models.identity import AccountCategory, AccountStatus, User, UserProfile
from app.models.packaging import HolderType
from app.models.packing import PackingTaskStatus
from app.models.procurement import PurchaseOrder, PurchaseOrderStatus
from app.models.rbac import ScopeType
from app.repositories.farmer_repo import FarmerRepository
from app.repositories.rbac_repo import RoleRepository, ScopeRepository
from app.repositories.user_repo import UserRepository
from app.schemas.farmer import (
    ProduceAvailabilityCreateRequest,
    ProduceAvailabilityResponse,
    ProduceAvailabilityUpdateRequest,
)
from app.schemas.packaging import PackagingHolderBalanceResponse
from app.schemas.packing import PackingTaskResponse, PackingTaskTransitionRequest
from app.schemas.procurement import (
    FarmerResponseRecordRequest,
    PurchaseOrderDetailResponse,
    PurchaseOrderSummaryResponse,
)
from app.schemas.whatsapp import FarmerAccountProvisionRequest, FarmerPortalProfileResponse
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor, AuthorizationPolicyService
from app.services.farmer_service import FarmerService
from app.services.packaging_service import PackagingService
from app.services.packing_service import PackingService
from app.services.procurement_service import ProcurementService


class FarmerPortalService:
    """Scoped service for farmers accessing their own POs, availability, and profile."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.farmer_repo = FarmerRepository(db)
        self.farmer_service = FarmerService(db)
        self.proc_service = ProcurementService(db)
        self.user_repo = UserRepository(db)
        self.role_repo = RoleRepository(db)
        self.scope_repo = ScopeRepository(db)
        self.audit = AuditService(db)

    def _get_farmer_for_actor(self, actor: AuthenticatedActor) -> Farmer:
        if actor.user.account_category != AccountCategory.FARMER.value:
            raise ForbiddenException(message="Farmer portal access requires a farmer account.")
        farmer = self.db.scalar(
            select(Farmer).where(
                Farmer.linked_user_id == actor.user.id,
                Farmer.deleted_at.is_(None),
                Farmer.status == FarmerStatus.ACTIVE.value,
            )
        )
        if farmer is None:
            raise ForbiddenException(
                message="Your account is not linked to an active farmer profile."
            )
        return farmer

    def provision_farmer_account(
        self,
        farmer_id: UUID,
        payload: FarmerAccountProvisionRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> FarmerPortalProfileResponse:
        AuthorizationPolicyService.assert_can_access_farmer(actor, str(farmer_id))
        farmer = self.farmer_repo.get_by_id(farmer_id)
        if farmer is None:
            raise NotFoundException(message="Farmer not found.")
        if farmer.linked_user_id is not None:
            raise ConflictException(message="This farmer already has a portal account.")

        pw_errors = validate_password_strength(payload.password)
        if pw_errors:
            raise AppException(
                message=" ".join(pw_errors),
                code="WEAK_PASSWORD",
                status_code=400,
            )
        if self.user_repo.get_by_mobile(farmer.mobile_number) is not None:
            raise ConflictException(
                message="A user account with this mobile number already exists."
            )

        user = User(
            full_name=farmer.full_name,
            mobile_number=farmer.mobile_number,
            account_category=AccountCategory.FARMER.value,
            status=AccountStatus.ACTIVE.value,
            mobile_verified=True,
            password_hash=hash_password(payload.password),
        )
        self.db.add(user)
        self.db.flush()
        self.db.add(UserProfile(user_id=user.id))
        farmer.preferred_language = payload.preferred_language

        role = self.role_repo.get_by_slug(UserRole.FARMER.value)
        if role is not None:
            self.role_repo.replace_user_roles(user.id, [role.id], assigned_by=actor.user.id)
        self.scope_repo.replace_user_scopes(
            user.id,
            [(ScopeType.FARMER_PROFILE.value, str(farmer.id))],
            created_by=actor.user.id,
        )

        farmer.linked_user_id = user.id
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="farmer",
            target_entity_id=farmer.id,
            action="farmer.portal_account_provisioned",
            ip_address=ip_address,
            details={"user_id": str(user.id)},
        )
        return FarmerPortalProfileResponse(
            farmer_id=farmer.id,
            farmer_code=farmer.farmer_code,
            full_name=farmer.full_name,
            mobile_number=farmer.mobile_number,
            village=farmer.village,
            district=farmer.district,
            pickup_address=farmer.pickup_address,
            preferred_communication=farmer.preferred_communication,
            preferred_language=farmer.preferred_language,
            status=farmer.status,
        )

    def get_profile(self, actor: AuthenticatedActor) -> FarmerPortalProfileResponse:
        f = self._get_farmer_for_actor(actor)
        return FarmerPortalProfileResponse(
            farmer_id=f.id,
            farmer_code=f.farmer_code,
            full_name=f.full_name,
            mobile_number=f.mobile_number,
            village=f.village,
            district=f.district,
            pickup_address=f.pickup_address,
            preferred_communication=f.preferred_communication,
            preferred_language=f.preferred_language,
            status=f.status,
        )

    def list_purchase_orders(self, actor: AuthenticatedActor) -> list[PurchaseOrderSummaryResponse]:
        f = self._get_farmer_for_actor(actor)
        pos = list(
            self.db.scalars(
                select(PurchaseOrder)
                .options(selectinload(PurchaseOrder.farmer), selectinload(PurchaseOrder.items))
                .where(PurchaseOrder.farmer_id == f.id, PurchaseOrder.deleted_at.is_(None))
                .order_by(desc(PurchaseOrder.created_at))
            ).all()
        )
        return [
            PurchaseOrderSummaryResponse(
                id=p.id,
                po_number=p.po_number,
                farmer_id=p.farmer_id,
                farmer_code=f.farmer_code,
                farmer_name=f.full_name,
                farmer_mobile=f.mobile_number,
                demand_date=p.demand_date,
                expected_collection_date=p.expected_collection_date,
                status=p.status,
                farmer_response=p.farmer_response,
                total_amount=p.total_amount,
                item_count=len(p.items),
                is_manual_stock=p.is_manual_stock,
                margin_warning=None,
                created_at=p.created_at,
            )
            for p in pos
        ]

    @staticmethod
    def _sanitize_po_for_farmer(detail: PurchaseOrderDetailResponse) -> PurchaseOrderDetailResponse:
        return detail.model_copy(
            update={
                "margin_warning": None,
                "excess_purchase_reason": None,
                "is_manual_stock": False,
                "notes": None,
                "status_history": [
                    h.model_copy(update={"changed_by": None}) for h in detail.status_history
                ],
            }
        )

    def get_purchase_order(
        self, po_id: UUID, actor: AuthenticatedActor
    ) -> PurchaseOrderDetailResponse:
        f = self._get_farmer_for_actor(actor)
        po = self.proc_service.repo.get_po_by_id(po_id)
        if po is None:
            raise NotFoundException(message="Purchase order not found.")
        if po.farmer_id != f.id:
            raise ForbiddenException(message="You may only view your own purchase orders.")
        return self._sanitize_po_for_farmer(self.proc_service.to_detail_response(po))

    def respond_to_purchase_order(
        self,
        po_id: UUID,
        payload: FarmerResponseRecordRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> PurchaseOrderDetailResponse:
        f = self._get_farmer_for_actor(actor)
        po = self.proc_service.repo.get_po_by_id(po_id)
        if po is None:
            raise NotFoundException(message="Purchase order not found.")
        if po.farmer_id != f.id:
            raise ForbiddenException(message="You may only respond to your own purchase orders.")
        if po.status == PurchaseOrderStatus.DRAFT.value:
            raise AppException(
                message="Draft purchase orders cannot be responded to before dispatch.",
                code="INVALID_PO_STATUS",
                status_code=400,
            )
        updated = self.proc_service.record_farmer_response(
            po_id, payload, actor, ip_address=ip_address
        )
        return self._sanitize_po_for_farmer(self.proc_service.to_detail_response(updated))

    def list_availabilities(self, actor: AuthenticatedActor) -> list[ProduceAvailabilityResponse]:
        f = self._get_farmer_for_actor(actor)
        items = self.farmer_repo.list_availability(f.id)
        return [self._serialize_avail(a) for a in items]

    def add_availability(
        self,
        payload: ProduceAvailabilityCreateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProduceAvailabilityResponse:
        f = self._get_farmer_for_actor(actor)
        item = self.farmer_service.add_availability(f.id, payload, actor, ip_address=ip_address)
        return self._serialize_avail(item)

    def update_availability(
        self,
        availability_id: UUID,
        payload: ProduceAvailabilityUpdateRequest,
        actor: AuthenticatedActor,
        ip_address: str | None = None,
    ) -> ProduceAvailabilityResponse:
        f = self._get_farmer_for_actor(actor)
        item = self.farmer_service.update_availability(
            f.id, availability_id, payload, actor, ip_address=ip_address
        )
        return self._serialize_avail(item)

    @staticmethod
    def _serialize_avail(a: FarmerProduceAvailability) -> ProduceAvailabilityResponse:
        return ProduceAvailabilityResponse(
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

    def list_packing_tasks(self, actor: AuthenticatedActor) -> list[PackingTaskResponse]:
        f = self._get_farmer_for_actor(actor)
        return PackingService(self.db).list_tasks(
            packing_location_type="farm",
            farmer_id=f.id,
        )

    def mark_packing_task_packed(
        self, task_id: UUID, actor: AuthenticatedActor
    ) -> PackingTaskResponse:
        f = self._get_farmer_for_actor(actor)
        svc = PackingService(self.db)
        task = svc.get_task(task_id)
        if task.farmer_id != f.id or task.packing_location_type != "farm":
            raise ForbiddenException(message="You can only update your own packing tasks.")
        return svc.transition_status(
            task_id,
            PackingTaskTransitionRequest(to_status=PackingTaskStatus.PACKED),
            actor,
        )

    def list_packaging_balances(
        self, actor: AuthenticatedActor
    ) -> list[PackagingHolderBalanceResponse]:
        f = self._get_farmer_for_actor(actor)
        all_farmer = PackagingService(self.db).list_holder_balances(
            holder_type=HolderType.FARMER.value
        )
        return [b for b in all_farmer if b.holder_id == f.id]
