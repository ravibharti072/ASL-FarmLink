"""Repository layer for unified packing tasks."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.order import Order
from app.models.packing import PackingTask, PackingTaskItem
from app.models.procurement import PurchaseOrder
from app.utils.codes import next_prefixed_code


class PackingRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def next_task_code(self) -> str:
        return next_prefixed_code(
            self.db,
            seq_name="seq_packing_task_code",
            prefix="PCK",
            model_cls=PackingTask,
            column_name="task_code",
        )

    def create_task(self, task: PackingTask) -> PackingTask:
        self.db.add(task)
        self.db.flush()
        return task

    def get_task(self, task_id: UUID, *, for_update: bool = False) -> PackingTask | None:
        stmt = (
            select(PackingTask)
            .options(
                selectinload(PackingTask.farmer),
                selectinload(PackingTask.items).selectinload(PackingTaskItem.packaging_material),
            )
            .where(PackingTask.id == task_id, PackingTask.deleted_at.is_(None))
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def list_tasks(
        self,
        *,
        status: str | None = None,
        packing_location_type: str | None = None,
        farmer_id: UUID | None = None,
        order_id: UUID | None = None,
        purchase_order_id: UUID | None = None,
        limit: int = 200,
    ) -> list[PackingTask]:
        stmt = (
            select(PackingTask)
            .options(
                selectinload(PackingTask.farmer),
                selectinload(PackingTask.items).selectinload(PackingTaskItem.packaging_material),
            )
            .where(PackingTask.deleted_at.is_(None))
            .order_by(PackingTask.created_at.desc())
            .limit(limit)
        )
        if status:
            stmt = stmt.where(PackingTask.status == status)
        if packing_location_type:
            stmt = stmt.where(PackingTask.packing_location_type == packing_location_type)
        if farmer_id:
            stmt = stmt.where(PackingTask.farmer_id == farmer_id)
        if order_id:
            stmt = stmt.where(PackingTask.order_id == order_id)
        if purchase_order_id:
            stmt = stmt.where(PackingTask.purchase_order_id == purchase_order_id)
        return list(self.db.scalars(stmt).all())

    def get_order_numbers(self, order_ids: set[UUID]) -> dict[UUID, str]:
        if not order_ids:
            return {}
        rows = self.db.execute(
            select(Order.id, Order.order_number).where(Order.id.in_(order_ids))
        ).all()
        return {oid: num for oid, num in rows}

    def get_po_numbers(self, po_ids: set[UUID]) -> dict[UUID, str]:
        if not po_ids:
            return {}
        rows = self.db.execute(
            select(PurchaseOrder.id, PurchaseOrder.po_number).where(
                PurchaseOrder.id.in_(po_ids)
            )
        ).all()
        return {pid: num for pid, num in rows}
