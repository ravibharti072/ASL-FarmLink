"""Business logic for unified farm and central-store packing tasks."""

from decimal import Decimal
from uuid import UUID

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, NotFoundException
from app.core.security import utc_now
from app.models.farmer import Farmer
from app.models.order import Order, OrderStatus, OrderStatusHistory
from app.models.packaging import (
    HolderType,
    PackagingMaterial,
    PackagingMaterialType,
    PackagingMovementType,
    PackingMode,
)
from app.models.packing import PackingTask, PackingTaskItem, PackingTaskStatus
from app.models.procurement import PurchaseOrder
from app.models.product import Product
from app.repositories.packing_repo import PackingRepository
from app.repositories.system_repo import CompanySettingsRepository
from app.schemas.packaging import PackagingMovementCreateRequest
from app.schemas.packing import (
    PackingSummaryResponse,
    PackingTaskCreateRequest,
    PackingTaskItemResponse,
    PackingTaskResponse,
    PackingTaskTransitionRequest,
    PackingWhatsAppMessageResponse,
)
from app.services.audit_service import AuditService
from app.services.authorization_service import AuthenticatedActor
from app.services.packaging_service import PackagingService

_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    PackingTaskStatus.PENDING.value: {
        PackingTaskStatus.MATERIALS_ISSUED.value,
        PackingTaskStatus.PACKING.value,
        PackingTaskStatus.CANCELLED.value,
    },
    PackingTaskStatus.MATERIALS_ISSUED.value: {
        PackingTaskStatus.PACKING.value,
        PackingTaskStatus.PACKED.value,
        PackingTaskStatus.CANCELLED.value,
    },
    PackingTaskStatus.PACKING.value: {
        PackingTaskStatus.PACKED.value,
        PackingTaskStatus.CANCELLED.value,
    },
    PackingTaskStatus.PACKED.value: {
        PackingTaskStatus.DISPATCHED.value,
    },
    PackingTaskStatus.DISPATCHED.value: set(),
    PackingTaskStatus.CANCELLED.value: set(),
}


class PackingService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = PackingRepository(db)
        self.settings_repo = CompanySettingsRepository(db)
        self.packaging = PackagingService(db)
        self.audit = AuditService(db)

    def _to_response(
        self,
        task: PackingTask,
        order_numbers: dict[UUID, str],
        po_numbers: dict[UUID, str],
    ) -> PackingTaskResponse:
        return PackingTaskResponse(
            id=task.id,
            task_code=task.task_code,
            packing_location_type=task.packing_location_type,
            farmer_id=task.farmer_id,
            farmer_name=task.farmer.full_name if task.farmer else None,
            farmer_code=task.farmer.farmer_code if task.farmer else None,
            order_id=task.order_id,
            order_number=order_numbers.get(task.order_id) if task.order_id else None,
            purchase_order_id=task.purchase_order_id,
            po_number=po_numbers.get(task.purchase_order_id) if task.purchase_order_id else None,
            assigned_to_user_id=task.assigned_to_user_id,
            scheduled_date=task.scheduled_date,
            status=task.status,
            packing_notes=task.packing_notes,
            cancellation_reason=task.cancellation_reason,
            materials_issued_at=task.materials_issued_at,
            packed_at=task.packed_at,
            dispatched_at=task.dispatched_at,
            created_at=task.created_at,
            updated_at=task.updated_at,
            items=[
                PackingTaskItemResponse(
                    id=item.id,
                    product_id=item.product_id,
                    order_item_id=item.order_item_id,
                    packaging_material_id=item.packaging_material_id,
                    packaging_material_name=(
                        item.packaging_material.name if item.packaging_material else None
                    ),
                    packaging_material_type=(
                        item.packaging_material.material_type
                        if item.packaging_material
                        else None
                    ),
                    packaging_material_unit=(
                        item.packaging_material.unit if item.packaging_material else None
                    ),
                    product_name_snapshot=item.product_name_snapshot,
                    hindi_name_snapshot=item.hindi_name_snapshot,
                    unit=item.unit,
                    target_quantity=item.target_quantity,
                    pack_count=item.pack_count,
                    weight_per_pack=item.weight_per_pack,
                    pack_label=item.pack_label,
                    expected_material_qty=item.expected_material_qty,
                    material_used_qty=item.material_used_qty,
                    packed_qty_confirmed=item.packed_qty_confirmed,
                    instructions=item.instructions,
                )
                for item in task.items
            ],
        )

    def get_summary(self) -> PackingSummaryResponse:
        settings = self.settings_repo.get_or_create_default()
        tasks = self.repo.list_tasks(limit=1000)
        return PackingSummaryResponse(
            default_packing_mode=settings.default_packing_mode,
            total_tasks=len(tasks),
            pending_count=sum(1 for t in tasks if t.status == PackingTaskStatus.PENDING.value),
            materials_issued_count=sum(
                1 for t in tasks if t.status == PackingTaskStatus.MATERIALS_ISSUED.value
            ),
            packing_count=sum(1 for t in tasks if t.status == PackingTaskStatus.PACKING.value),
            packed_count=sum(1 for t in tasks if t.status == PackingTaskStatus.PACKED.value),
            dispatched_count=sum(
                1 for t in tasks if t.status == PackingTaskStatus.DISPATCHED.value
            ),
            farm_tasks_count=sum(
                1 for t in tasks if t.packing_location_type == PackingMode.FARM.value
            ),
            store_tasks_count=sum(
                1 for t in tasks if t.packing_location_type == PackingMode.CENTRAL_STORE.value
            ),
        )

    def list_tasks(
        self,
        *,
        status: str | None = None,
        packing_location_type: str | None = None,
        farmer_id: UUID | None = None,
        order_id: UUID | None = None,
        purchase_order_id: UUID | None = None,
    ) -> list[PackingTaskResponse]:
        tasks = self.repo.list_tasks(
            status=status,
            packing_location_type=packing_location_type,
            farmer_id=farmer_id,
            order_id=order_id,
            purchase_order_id=purchase_order_id,
        )
        order_ids = {t.order_id for t in tasks if t.order_id is not None}
        po_ids = {t.purchase_order_id for t in tasks if t.purchase_order_id is not None}
        order_numbers = self.repo.get_order_numbers(order_ids)
        po_numbers = self.repo.get_po_numbers(po_ids)
        return [self._to_response(t, order_numbers, po_numbers) for t in tasks]

    def get_task(self, task_id: UUID) -> PackingTaskResponse:
        task = self.repo.get_task(task_id)
        if task is None:
            raise NotFoundException(message="Packing task not found.")
        order_numbers = self.repo.get_order_numbers({task.order_id} if task.order_id else set())
        po_numbers = self.repo.get_po_numbers(
            {task.purchase_order_id} if task.purchase_order_id else set()
        )
        return self._to_response(task, order_numbers, po_numbers)

    def create_task(
        self, payload: PackingTaskCreateRequest, actor: AuthenticatedActor
    ) -> PackingTaskResponse:
        settings = self.settings_repo.get_or_create_default()
        location_type = (
            payload.packing_location_type.value
            if payload.packing_location_type is not None
            else settings.default_packing_mode
        )

        if location_type == PackingMode.FARM.value:
            if payload.farmer_id is None:
                raise AppException(
                    message="farmer_id is required when packing_location_type is 'farm'.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="PACKING_FARMER_REQUIRED",
                )
            farmer = self.db.scalar(
                select(Farmer).where(Farmer.id == payload.farmer_id, Farmer.deleted_at.is_(None))
            )
            if farmer is None:
                raise NotFoundException(message="Selected farmer was not found.")
        elif payload.farmer_id is not None:
            farmer = self.db.scalar(
                select(Farmer).where(Farmer.id == payload.farmer_id, Farmer.deleted_at.is_(None))
            )
            if farmer is None:
                raise NotFoundException(message="Selected farmer was not found.")

        if payload.order_id is not None:
            order = self.db.scalar(
                select(Order).where(Order.id == payload.order_id, Order.deleted_at.is_(None))
            )
            if order is None:
                raise NotFoundException(message="Linked customer order was not found.")

        if payload.purchase_order_id is not None:
            po = self.db.scalar(
                select(PurchaseOrder).where(
                    PurchaseOrder.id == payload.purchase_order_id,
                    PurchaseOrder.deleted_at.is_(None),
                )
            )
            if po is None:
                raise NotFoundException(message="Linked purchase order was not found.")

        task = PackingTask(
            task_code=self.repo.next_task_code(),
            packing_location_type=location_type,
            farmer_id=payload.farmer_id,
            order_id=payload.order_id,
            purchase_order_id=payload.purchase_order_id,
            assigned_to_user_id=payload.assigned_to_user_id,
            scheduled_date=payload.scheduled_date,
            status=PackingTaskStatus.PENDING.value,
            packing_notes=payload.packing_notes.strip() if payload.packing_notes else None,
            created_by=actor.user.id,
        )

        for item_in in payload.items:
            product = self.db.scalar(
                select(Product).where(
                    Product.id == item_in.product_id, Product.deleted_at.is_(None)
                )
            )
            if product is None:
                raise NotFoundException(message=f"Product {item_in.product_id} was not found.")

            expected_mat = Decimal("0.000")
            if item_in.packaging_material_id is not None:
                mat = self.db.scalar(
                    select(PackagingMaterial).where(
                        PackagingMaterial.id == item_in.packaging_material_id,
                        PackagingMaterial.deleted_at.is_(None),
                    )
                )
                if mat is None:
                    raise NotFoundException(
                        message=f"Packaging material {item_in.packaging_material_id} was not found."
                    )
                expected_mat = (
                    item_in.expected_material_qty
                    if item_in.expected_material_qty is not None
                    else Decimal(item_in.pack_count)
                ).quantize(Decimal("0.001"))

            task.items.append(
                PackingTaskItem(
                    product_id=product.id,
                    order_item_id=item_in.order_item_id,
                    packaging_material_id=item_in.packaging_material_id,
                    product_name_snapshot=product.name,
                    hindi_name_snapshot=product.hindi_name,
                    unit=(item_in.unit.strip() if item_in.unit else product.base_unit),
                    target_quantity=item_in.target_quantity,
                    pack_count=item_in.pack_count,
                    weight_per_pack=item_in.weight_per_pack,
                    pack_label=item_in.pack_label.strip() if item_in.pack_label else None,
                    expected_material_qty=expected_mat,
                    instructions=item_in.instructions.strip() if item_in.instructions else None,
                )
            )

        self.repo.create_task(task)
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="packing_task",
            target_entity_id=task.id,
            action="packing_task.created",
            details={
                "task_code": task.task_code,
                "packing_location_type": task.packing_location_type,
                "items_count": len(task.items),
            },
        )
        return self.get_task(task.id)

    def issue_materials(
        self, task_id: UUID, actor: AuthenticatedActor
    ) -> PackingTaskResponse:
        task = self.repo.get_task(task_id, for_update=True)
        if task is None:
            raise NotFoundException(message="Packing task not found.")
        if task.status != PackingTaskStatus.PENDING.value:
            raise AppException(
                message="Materials can only be issued for pending packing tasks.",
                status_code=status.HTTP_400_BAD_REQUEST,
                code="INVALID_PACKING_TRANSITION",
            )

        # In farm mode, issue expected materials from central warehouse -> farmer holder.
        # In central_store mode, materials remain in warehouse until consumed at 'packed'.
        if task.packing_location_type == PackingMode.FARM.value:
            if task.farmer_id is None:
                raise AppException(
                    message="Farm packing task is missing a farmer.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="PACKING_FARMER_REQUIRED",
                )
            for item in task.items:
                if (
                    item.packaging_material_id is not None
                    and item.expected_material_qty > Decimal("0.000")
                ):
                    self.packaging.record_movement(
                        PackagingMovementCreateRequest(
                            material_id=item.packaging_material_id,
                            movement_type=PackagingMovementType.ISSUE,
                            quantity=item.expected_material_qty,
                            holder_type=HolderType.FARMER,
                            holder_id=task.farmer_id,
                            reference_type="packing_task",
                            reference_id=task.task_code,
                            reason=(
                                f"Auto-issued for {task.task_code} "
                                f"({item.product_name_snapshot})"
                            ),
                        ),
                        actor,
                    )

        task.status = PackingTaskStatus.MATERIALS_ISSUED.value
        task.materials_issued_at = utc_now()
        self.db.flush()

        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="packing_task",
            target_entity_id=task.id,
            action="packing_task.materials_issued",
            details={"task_code": task.task_code, "location": task.packing_location_type},
        )
        return self.get_task(task.id)

    def transition_status(
        self,
        task_id: UUID,
        payload: PackingTaskTransitionRequest,
        actor: AuthenticatedActor,
    ) -> PackingTaskResponse:
        task = self.repo.get_task(task_id, for_update=True)
        if task is None:
            raise NotFoundException(message="Packing task not found.")

        target = payload.to_status.value
        if target not in _ALLOWED_TRANSITIONS.get(task.status, set()):
            raise AppException(
                message=f"Cannot move packing task from '{task.status}' to '{target}'.",
                status_code=status.HTTP_400_BAD_REQUEST,
                code="INVALID_PACKING_TRANSITION",
            )

        if target == PackingTaskStatus.MATERIALS_ISSUED.value:
            return self.issue_materials(task_id, actor)

        if target == PackingTaskStatus.CANCELLED.value:
            task.status = PackingTaskStatus.CANCELLED.value
            task.cancellation_reason = payload.reason.strip() if payload.reason else None

        elif target == PackingTaskStatus.PACKING.value:
            task.status = PackingTaskStatus.PACKING.value

        elif target == PackingTaskStatus.PACKED.value:
            confirm_map = {
                c.item_id: c for c in (payload.item_confirmations or [])
            }
            for item in task.items:
                conf = confirm_map.get(item.id)
                if conf is not None:
                    if conf.packed_qty_confirmed is not None:
                        item.packed_qty_confirmed = conf.packed_qty_confirmed
                    if conf.material_used_qty is not None:
                        item.material_used_qty = conf.material_used_qty
                if item.packed_qty_confirmed is None:
                    item.packed_qty_confirmed = item.target_quantity

                # Auto-consume consumable materials when packing completes
                if (
                    item.packaging_material_id is not None
                    and item.packaging_material is not None
                    and item.packaging_material.material_type
                    == PackagingMaterialType.CONSUMABLE.value
                ):
                    used_qty = (
                        item.material_used_qty
                        if item.material_used_qty is not None
                        else item.expected_material_qty
                    )
                    if used_qty > Decimal("0.000"):
                        item.material_used_qty = used_qty
                        is_farm = task.packing_location_type == PackingMode.FARM.value
                        self.packaging.record_movement(
                            PackagingMovementCreateRequest(
                                material_id=item.packaging_material_id,
                                movement_type=PackagingMovementType.CONSUME,
                                quantity=used_qty,
                                holder_type=(
                                    HolderType.FARMER if is_farm else HolderType.WAREHOUSE
                                ),
                                holder_id=task.farmer_id if is_farm else None,
                                reference_type="packing_task",
                                reference_id=task.task_code,
                                reason=f"Consumed packing {item.product_name_snapshot}",
                            ),
                            actor,
                        )

            task.status = PackingTaskStatus.PACKED.value
            task.packed_at = utc_now()

            # Sync linked customer order to 'packed'
            if task.order_id is not None:
                order = self.db.scalar(
                    select(Order)
                    .where(Order.id == task.order_id, Order.deleted_at.is_(None))
                    .with_for_update()
                )
                if order is not None and order.status in (
                    OrderStatus.CONFIRMED.value,
                    OrderStatus.PROCESSING.value,
                ):
                    prev = order.status
                    order.status = OrderStatus.PACKED.value
                    self.db.add(
                        OrderStatusHistory(
                            order_id=order.id,
                            from_status=prev,
                            to_status=OrderStatus.PACKED.value,
                            reason=f"Packing task {task.task_code} marked packed",
                            changed_by=actor.user.id,
                        )
                    )

        elif target == PackingTaskStatus.DISPATCHED.value:
            task.status = PackingTaskStatus.DISPATCHED.value
            task.dispatched_at = utc_now()

        self.db.flush()
        self.audit.log_action(
            actor_id=actor.user.id,
            target_entity_type="packing_task",
            target_entity_id=task.id,
            action=f"packing_task.{target}",
            details={"task_code": task.task_code, "reason": payload.reason},
        )
        return self.get_task(task.id)

    def build_whatsapp_message(
        self, task_id: UUID, *, lang: str = "hi"
    ) -> PackingWhatsAppMessageResponse:
        task = self.get_task(task_id)
        if lang == "en":
            lines = [f"Packing List: {task.task_code}"]
            if task.scheduled_date:
                lines.append(f"Date: {task.scheduled_date.isoformat()}")
            if task.farmer_name:
                lines.append(f"Farmer: {task.farmer_name}")
            if task.order_number:
                lines.append(f"Order: {task.order_number}")
            lines.append("")
            for i, item in enumerate(task.items, start=1):
                pack_info = f"{item.pack_count} pack(s)"
                if item.weight_per_pack:
                    pack_info += f" x {item.weight_per_pack} {item.unit}"
                mat_info = (
                    f" | Material: {item.expected_material_qty} {item.packaging_material_name}"
                    if item.packaging_material_name
                    else ""
                )
                label_info = f" | Label: {item.pack_label}" if item.pack_label else ""
                lines.append(
                    f"{i}. {item.product_name_snapshot}: {item.target_quantity} {item.unit} "
                    f"({pack_info}){mat_info}{label_info}"
                )
                if item.instructions:
                    lines.append(f"   Note: {item.instructions}")
            if task.packing_notes:
                lines.append(f"\nInstructions: {task.packing_notes}")
            return PackingWhatsAppMessageResponse(
                task_code=task.task_code, lang="en", message="\n".join(lines)
            )

        lines = [f"पैकिंग सूची: {task.task_code}"]
        if task.scheduled_date:
            lines.append(f"तारीख: {task.scheduled_date.isoformat()}")
        if task.farmer_name:
            lines.append(f"किसान: {task.farmer_name}")
        if task.order_number:
            lines.append(f"ऑर्डर: {task.order_number}")
        lines.append("")
        for i, item in enumerate(task.items, start=1):
            pack_info = f"{item.pack_count} पैक"
            if item.weight_per_pack:
                pack_info += f" × {item.weight_per_pack} {item.unit}"
            mat_info = (
                f" | पैकिंग: {item.expected_material_qty} {item.packaging_material_name}"
                if item.packaging_material_name
                else ""
            )
            label_info = f" | लेबल: {item.pack_label}" if item.pack_label else ""
            lines.append(
                f"{i}. {item.hindi_name_snapshot}: {item.target_quantity} {item.unit} "
                f"({pack_info}){mat_info}{label_info}"
            )
            if item.instructions:
                lines.append(f"   निर्देश: {item.instructions}")
        if task.packing_notes:
            lines.append(f"\nविशेष निर्देश: {task.packing_notes}")
        return PackingWhatsAppMessageResponse(
            task_code=task.task_code, lang="hi", message="\n".join(lines)
        )
