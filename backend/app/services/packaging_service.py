"""Business logic for packaging materials master and holder-based ledger."""

from decimal import Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ForbiddenException, NotFoundException
from app.models.packaging import (
    HolderType,
    PackagingMaterial,
    PackagingMovement,
    PackagingMovementType,
)
from app.repositories.packaging_repo import PackagingRepository
from app.schemas.packaging import (
    PackagingHolderBalanceResponse,
    PackagingMaterialCreateRequest,
    PackagingMaterialResponse,
    PackagingMaterialUpdateRequest,
    PackagingMovementCreateRequest,
    PackagingMovementResponse,
    PackagingSummaryResponse,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor

_TRACKED_HOLDERS = {
    HolderType.FARMER.value,
    HolderType.CUSTOMER.value,
    HolderType.DRIVER.value,
}

_ADJUST_TYPES = {
    PackagingMovementType.ADJUSTMENT_IN.value,
    PackagingMovementType.ADJUSTMENT_OUT.value,
}


class PackagingService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = PackagingRepository(db)
        self.audit = AuditService(db)

    def _to_material_response(
        self, material: PackagingMaterial, held_externally: Decimal
    ) -> PackagingMaterialResponse:
        return PackagingMaterialResponse(
            id=material.id,
            material_code=material.material_code,
            name=material.name,
            hindi_name=material.hindi_name,
            material_type=material.material_type,
            unit=material.unit,
            stock_on_hand=material.stock_on_hand,
            held_externally_qty=held_externally,
            reorder_level=material.reorder_level,
            unit_cost=material.unit_cost,
            default_capacity_qty=material.default_capacity_qty,
            capacity_unit=material.capacity_unit,
            is_active=material.is_active,
            is_low_stock=(
                material.reorder_level > Decimal("0.000")
                and material.stock_on_hand <= material.reorder_level
            ),
            notes=material.notes,
            created_at=material.created_at,
            updated_at=material.updated_at,
        )

    def get_summary(self) -> PackagingSummaryResponse:
        materials = self.repo.list_materials()
        balances = self.repo.compute_holder_balances()

        held_farmers = Decimal("0.000")
        held_customers = Decimal("0.000")
        held_drivers = Decimal("0.000")
        for (_, h_type, _), qty in balances.items():
            if h_type == HolderType.FARMER.value:
                held_farmers += qty
            elif h_type == HolderType.CUSTOMER.value:
                held_customers += qty
            elif h_type == HolderType.DRIVER.value:
                held_drivers += qty

        return PackagingSummaryResponse(
            total_materials=len(materials),
            active_materials=sum(1 for m in materials if m.is_active),
            low_stock_count=sum(
                1
                for m in materials
                if m.is_active
                and m.reorder_level > Decimal("0.000")
                and m.stock_on_hand <= m.reorder_level
            ),
            warehouse_total_units=sum(
                (m.stock_on_hand for m in materials), Decimal("0.000")
            ),
            held_by_farmers_units=held_farmers,
            held_by_customers_units=held_customers,
            held_by_drivers_units=held_drivers,
        )

    def list_materials(self, *, active_only: bool = False) -> list[PackagingMaterialResponse]:
        materials = self.repo.list_materials(active_only=active_only)
        balances = self.repo.compute_holder_balances()
        held_by_material: dict[UUID, Decimal] = {}
        for (m_id, _, _), qty in balances.items():
            held_by_material[m_id] = held_by_material.get(m_id, Decimal("0.000")) + qty

        return [
            self._to_material_response(m, held_by_material.get(m.id, Decimal("0.000")))
            for m in materials
        ]

    def create_material(
        self, payload: PackagingMaterialCreateRequest, actor: AuthenticatedActor
    ) -> PackagingMaterialResponse:
        name = payload.name.strip()
        if self.repo.get_material_by_name(name) is not None:
            raise AppException(
                message=f"A packaging material named '{name}' already exists.",
                status_code=status.HTTP_409_CONFLICT,
                code="PACKAGING_MATERIAL_DUPLICATE",
            )

        material = PackagingMaterial(
            material_code=self.repo.next_material_code(),
            name=name,
            hindi_name=payload.hindi_name.strip(),
            material_type=payload.material_type.value,
            unit=payload.unit.value,
            stock_on_hand=Decimal("0.000"),
            reorder_level=payload.reorder_level,
            unit_cost=payload.unit_cost,
            default_capacity_qty=payload.default_capacity_qty,
            capacity_unit=payload.capacity_unit.strip() if payload.capacity_unit else None,
            is_active=True,
            notes=payload.notes.strip() if payload.notes else None,
        )
        self.repo.create_material(material)
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="packaging_material",
            target_entity_id=material.id,
            action="packaging_material.created",
            details={
                "material_code": material.material_code,
                "name": material.name,
                "material_type": material.material_type,
            },
        )
        return self._to_material_response(material, Decimal("0.000"))

    def update_material(
        self,
        material_id: UUID,
        payload: PackagingMaterialUpdateRequest,
        actor: AuthenticatedActor,
    ) -> PackagingMaterialResponse:
        material = self.repo.get_material(material_id, for_update=True)
        if material is None:
            raise NotFoundException(message="Packaging material not found.")

        if payload.name is not None:
            cleaned = payload.name.strip()
            existing = self.repo.get_material_by_name(cleaned)
            if existing is not None and existing.id != material.id:
                raise AppException(
                    message=f"A packaging material named '{cleaned}' already exists.",
                    status_code=status.HTTP_409_CONFLICT,
                    code="PACKAGING_MATERIAL_DUPLICATE",
                )
            material.name = cleaned
        if payload.hindi_name is not None:
            material.hindi_name = payload.hindi_name.strip()
        if payload.material_type is not None:
            material.material_type = payload.material_type.value
        if payload.unit is not None:
            material.unit = payload.unit.value
        if payload.reorder_level is not None:
            material.reorder_level = payload.reorder_level
        if payload.unit_cost is not None:
            material.unit_cost = payload.unit_cost
        if payload.default_capacity_qty is not None:
            material.default_capacity_qty = payload.default_capacity_qty
        if payload.capacity_unit is not None:
            material.capacity_unit = payload.capacity_unit.strip() or None
        if payload.is_active is not None:
            material.is_active = payload.is_active
        if payload.notes is not None:
            material.notes = payload.notes.strip() or None

        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="packaging_material",
            target_entity_id=material.id,
            action="packaging_material.updated",
            details={"material_code": material.material_code},
        )
        balances = self.repo.compute_holder_balances(material_id=material.id)
        held = sum(balances.values(), Decimal("0.000"))
        return self._to_material_response(material, held)

    def list_holder_balances(
        self,
        *,
        material_id: UUID | None = None,
        holder_type: str | None = None,
    ) -> list[PackagingHolderBalanceResponse]:
        balances = self.repo.compute_holder_balances(
            material_id=material_id,
            holder_type=holder_type,
        )
        if not balances:
            return []

        materials = {m.id: m for m in self.repo.list_materials()}
        holder_keys: set[tuple[str, UUID | None]] = {
            (h_type, h_id) for (_, h_type, h_id) in balances.keys()
        }
        labels = self.repo.resolve_holder_labels(holder_keys)

        results: list[PackagingHolderBalanceResponse] = []
        for (m_id, h_type, h_id), qty in balances.items():
            mat = materials.get(m_id)
            if mat is None:
                continue
            name, code = labels.get((h_type, h_id), (str(h_id), None))
            results.append(
                PackagingHolderBalanceResponse(
                    material_id=mat.id,
                    material_code=mat.material_code,
                    material_name=mat.name,
                    material_type=mat.material_type,
                    unit=mat.unit,
                    holder_type=h_type,
                    holder_id=h_id,
                    holder_name=name,
                    holder_code=code,
                    quantity_held=qty,
                )
            )
        results.sort(key=lambda r: (r.holder_type, r.holder_name.lower(), r.material_name.lower()))
        return results

    def list_movements(
        self,
        *,
        material_id: UUID | None = None,
        limit: int = 200,
    ) -> list[PackagingMovementResponse]:
        rows = self.repo.list_movements_with_materials(material_id=material_id, limit=limit)
        holder_keys: set[tuple[str, UUID | None]] = set()
        for mov, _ in rows:
            holder_keys.add((mov.from_holder_type, mov.from_holder_id))
            holder_keys.add((mov.to_holder_type, mov.to_holder_id))
        labels = self.repo.resolve_holder_labels(holder_keys)

        responses: list[PackagingMovementResponse] = []
        for mov, mat in rows:
            from_name, from_code = labels.get(
                (mov.from_holder_type, mov.from_holder_id), (mov.from_holder_type, None)
            )
            to_name, to_code = labels.get(
                (mov.to_holder_type, mov.to_holder_id), (mov.to_holder_type, None)
            )
            responses.append(
                PackagingMovementResponse(
                    id=mov.id,
                    material_id=mat.id,
                    material_code=mat.material_code,
                    material_name=mat.name,
                    movement_type=mov.movement_type,
                    quantity=mov.quantity,
                    unit=mov.unit,
                    from_holder_type=mov.from_holder_type,
                    from_holder_id=mov.from_holder_id,
                    from_holder_label=f"{from_name} ({from_code})" if from_code else from_name,
                    to_holder_type=mov.to_holder_type,
                    to_holder_id=mov.to_holder_id,
                    to_holder_label=f"{to_name} ({to_code})" if to_code else to_name,
                    reference_type=mov.reference_type,
                    reference_id=mov.reference_id,
                    reason=mov.reason,
                    created_at=mov.created_at,
                )
            )
        return responses

    def record_movement(
        self, payload: PackagingMovementCreateRequest, actor: AuthenticatedActor
    ) -> PackagingMovementResponse:
        m_type = payload.movement_type.value
        if m_type in _ADJUST_TYPES and not actor.has_permission("inventory.adjust"):
            raise ForbiddenException(
                message="inventory.adjust permission is required for packaging adjustments."
            )

        material = self.repo.get_material(payload.material_id, for_update=True)
        if material is None:
            raise NotFoundException(message="Packaging material not found.")

        qty = payload.quantity
        from_t = HolderType.EXTERNAL.value
        from_id: UUID | None = None
        to_t = HolderType.EXTERNAL.value
        to_id: UUID | None = None

        h_type = payload.holder_type.value if payload.holder_type else HolderType.WAREHOUSE.value
        h_id = payload.holder_id

        if m_type in (
            PackagingMovementType.PURCHASE_IN.value,
            PackagingMovementType.ADJUSTMENT_IN.value,
        ):
            from_t = HolderType.EXTERNAL.value
            to_t = HolderType.WAREHOUSE.value
            material.stock_on_hand += qty

        elif m_type == PackagingMovementType.ADJUSTMENT_OUT.value:
            if material.stock_on_hand < qty:
                raise AppException(
                    message="Insufficient warehouse packaging stock for adjustment.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INSUFFICIENT_PACKAGING_STOCK",
                )
            from_t = HolderType.WAREHOUSE.value
            to_t = HolderType.EXTERNAL.value
            material.stock_on_hand -= qty

        elif m_type == PackagingMovementType.ISSUE.value:
            if h_type not in _TRACKED_HOLDERS or h_id is None:
                raise AppException(
                    message="Issuing requires a farmer, customer, or driver holder and ID.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INVALID_PACKAGING_HOLDER",
                )
            if not self.repo.holder_exists(h_type, h_id):
                raise NotFoundException(message=f"Selected {h_type} was not found.")
            if material.stock_on_hand < qty:
                raise AppException(
                    message=(
                        f"Insufficient warehouse stock for {material.name}. "
                        f"Available: {material.stock_on_hand} {material.unit}."
                    ),
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INSUFFICIENT_PACKAGING_STOCK",
                )
            from_t = HolderType.WAREHOUSE.value
            to_t = h_type
            to_id = h_id
            material.stock_on_hand -= qty

        elif m_type == PackagingMovementType.RETURN.value:
            if h_type not in _TRACKED_HOLDERS or h_id is None:
                raise AppException(
                    message="Returning requires a farmer, customer, or driver holder and ID.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INVALID_PACKAGING_HOLDER",
                )
            if not self.repo.holder_exists(h_type, h_id):
                raise NotFoundException(message=f"Selected {h_type} was not found.")
            held = self.repo.get_single_holder_balance(material.id, h_type, h_id)
            if held < qty:
                raise AppException(
                    message=(
                        f"Holder currently has only {held} {material.unit} of {material.name}."
                    ),
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INSUFFICIENT_HOLDER_BALANCE",
                )
            from_t = h_type
            from_id = h_id
            to_t = HolderType.WAREHOUSE.value
            material.stock_on_hand += qty

        elif m_type in (
            PackagingMovementType.CONSUME.value,
            PackagingMovementType.DAMAGED.value,
            PackagingMovementType.LOST.value,
        ):
            if h_type == HolderType.WAREHOUSE.value:
                if material.stock_on_hand < qty:
                    raise AppException(
                        message=(
                            f"Insufficient warehouse stock for {material.name}. "
                            f"Available: {material.stock_on_hand} {material.unit}."
                        ),
                        status_code=status.HTTP_400_BAD_REQUEST,
                        code="INSUFFICIENT_PACKAGING_STOCK",
                    )
                from_t = HolderType.WAREHOUSE.value
                to_t = HolderType.EXTERNAL.value
                material.stock_on_hand -= qty
            elif h_type in _TRACKED_HOLDERS and h_id is not None:
                if not self.repo.holder_exists(h_type, h_id):
                    raise NotFoundException(message=f"Selected {h_type} was not found.")
                held = self.repo.get_single_holder_balance(material.id, h_type, h_id)
                if held < qty:
                    raise AppException(
                        message=(
                            f"Holder currently has only {held} {material.unit} of {material.name}."
                        ),
                        status_code=status.HTTP_400_BAD_REQUEST,
                        code="INSUFFICIENT_HOLDER_BALANCE",
                    )
                from_t = h_type
                from_id = h_id
                to_t = HolderType.EXTERNAL.value
            else:
                raise AppException(
                    message="Select warehouse or a valid farmer/customer/driver holder.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="INVALID_PACKAGING_HOLDER",
                )

        movement = PackagingMovement(
            material_id=material.id,
            movement_type=m_type,
            quantity=qty,
            unit=material.unit,
            from_holder_type=from_t,
            from_holder_id=from_id,
            to_holder_type=to_t,
            to_holder_id=to_id,
            reference_type=payload.reference_type.strip() if payload.reference_type else None,
            reference_id=payload.reference_id.strip() if payload.reference_id else None,
            reason=payload.reason.strip() if payload.reason else None,
            performed_by_user_id=actor.user.id,
        )
        self.repo.create_movement(movement)
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="packaging_movement",
            target_entity_id=movement.id,
            action=f"packaging.{m_type}",
            details={
                "material_code": material.material_code,
                "quantity": str(qty),
                "from_holder_type": from_t,
                "to_holder_type": to_t,
            },
        )

        labels = self.repo.resolve_holder_labels({(from_t, from_id), (to_t, to_id)})
        from_name, from_code = labels.get((from_t, from_id), (from_t, None))
        to_name, to_code = labels.get((to_t, to_id), (to_t, None))

        return PackagingMovementResponse(
            id=movement.id,
            material_id=material.id,
            material_code=material.material_code,
            material_name=material.name,
            movement_type=movement.movement_type,
            quantity=movement.quantity,
            unit=movement.unit,
            from_holder_type=from_t,
            from_holder_id=from_id,
            from_holder_label=f"{from_name} ({from_code})" if from_code else from_name,
            to_holder_type=to_t,
            to_holder_id=to_id,
            to_holder_label=f"{to_name} ({to_code})" if to_code else to_name,
            reference_type=movement.reference_type,
            reference_id=movement.reference_id,
            reason=movement.reason,
            created_at=movement.created_at,
        )
