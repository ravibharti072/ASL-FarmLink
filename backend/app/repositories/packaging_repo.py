"""Repository layer for packaging materials and holder-based movement ledger."""

from collections import defaultdict
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.farmer import Farmer
from app.models.identity import User
from app.models.packaging import HolderType, PackagingMaterial, PackagingMovement
from app.utils.codes import next_prefixed_code

_EXTERNAL_TRACKED_HOLDERS = {
    HolderType.FARMER.value,
    HolderType.CUSTOMER.value,
    HolderType.DRIVER.value,
}


class PackagingRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def next_material_code(self) -> str:
        return next_prefixed_code(
            self.db,
            seq_name="seq_packaging_material_code",
            prefix="PKG",
            model_cls=PackagingMaterial,
            column_name="material_code",
        )

    def get_material(
        self, material_id: UUID, *, for_update: bool = False
    ) -> PackagingMaterial | None:
        stmt = select(PackagingMaterial).where(
            PackagingMaterial.id == material_id,
            PackagingMaterial.deleted_at.is_(None),
        )
        if for_update:
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)

    def get_material_by_name(self, name: str) -> PackagingMaterial | None:
        stmt = select(PackagingMaterial).where(
            PackagingMaterial.name == name,
            PackagingMaterial.deleted_at.is_(None),
        )
        return self.db.scalar(stmt)

    def list_materials(self, *, active_only: bool = False) -> list[PackagingMaterial]:
        stmt = select(PackagingMaterial).where(PackagingMaterial.deleted_at.is_(None))
        if active_only:
            stmt = stmt.where(PackagingMaterial.is_active.is_(True))
        stmt = stmt.order_by(PackagingMaterial.name.asc())
        return list(self.db.scalars(stmt).all())

    def create_material(self, material: PackagingMaterial) -> PackagingMaterial:
        self.db.add(material)
        self.db.flush()
        return material

    def create_movement(self, movement: PackagingMovement) -> PackagingMovement:
        self.db.add(movement)
        self.db.flush()
        return movement

    def list_movements_with_materials(
        self,
        *,
        material_id: UUID | None = None,
        limit: int = 200,
    ) -> list[tuple[PackagingMovement, PackagingMaterial]]:
        stmt = (
            select(PackagingMovement, PackagingMaterial)
            .join(PackagingMaterial, PackagingMaterial.id == PackagingMovement.material_id)
            .order_by(PackagingMovement.created_at.desc())
            .limit(limit)
        )
        if material_id is not None:
            stmt = stmt.where(PackagingMovement.material_id == material_id)
        return list(self.db.execute(stmt).all())

    def compute_holder_balances(
        self,
        *,
        material_id: UUID | None = None,
        holder_type: str | None = None,
        holder_id: UUID | None = None,
    ) -> dict[tuple[UUID, str, UUID], Decimal]:
        """Compute net quantity held per (material_id, holder_type, holder_id)."""
        stmt = select(
            PackagingMovement.material_id,
            PackagingMovement.from_holder_type,
            PackagingMovement.from_holder_id,
            PackagingMovement.to_holder_type,
            PackagingMovement.to_holder_id,
            PackagingMovement.quantity,
        )
        if material_id is not None:
            stmt = stmt.where(PackagingMovement.material_id == material_id)

        balances: dict[tuple[UUID, str, UUID], Decimal] = defaultdict(lambda: Decimal("0.000"))
        for m_id, from_t, from_id, to_t, to_id, qty in self.db.execute(stmt).all():
            if to_t in _EXTERNAL_TRACKED_HOLDERS and to_id is not None:
                balances[(m_id, to_t, to_id)] += qty
            if from_t in _EXTERNAL_TRACKED_HOLDERS and from_id is not None:
                balances[(m_id, from_t, from_id)] -= qty

        filtered: dict[tuple[UUID, str, UUID], Decimal] = {}
        for key, qty in balances.items():
            if qty <= Decimal("0.000"):
                continue
            _, h_type, h_id = key
            if holder_type is not None and h_type != holder_type:
                continue
            if holder_id is not None and h_id != holder_id:
                continue
            filtered[key] = qty
        return filtered

    def resolve_holder_labels(
        self, holders: set[tuple[str, UUID | None]]
    ) -> dict[tuple[str, UUID | None], tuple[str, str | None]]:
        """Resolve human-readable (display_name, code) for holder tuples."""
        labels: dict[tuple[str, UUID | None], tuple[str, str | None]] = {}
        farmer_ids: list[UUID] = []
        customer_ids: list[UUID] = []
        driver_ids: list[UUID] = []

        for h_type, h_id in holders:
            if h_type == HolderType.WAREHOUSE.value:
                labels[(h_type, h_id)] = ("Central Warehouse", None)
            elif h_type == HolderType.EXTERNAL.value:
                labels[(h_type, h_id)] = ("External / Consumed", None)
            elif h_type == HolderType.FARMER.value and h_id is not None:
                farmer_ids.append(h_id)
            elif h_type == HolderType.CUSTOMER.value and h_id is not None:
                customer_ids.append(h_id)
            elif h_type == HolderType.DRIVER.value and h_id is not None:
                driver_ids.append(h_id)

        if farmer_ids:
            for f in self.db.scalars(select(Farmer).where(Farmer.id.in_(farmer_ids))).all():
                labels[(HolderType.FARMER.value, f.id)] = (f.full_name, f.farmer_code)

        if customer_ids:
            for c in self.db.scalars(select(Customer).where(Customer.id.in_(customer_ids))).all():
                labels[(HolderType.CUSTOMER.value, c.id)] = (c.business_name, c.customer_code)

        if driver_ids:
            for u in self.db.scalars(select(User).where(User.id.in_(driver_ids))).all():
                name = u.profile.full_name if u.profile else (u.email or u.mobile or str(u.id))
                labels[(HolderType.DRIVER.value, u.id)] = (name, None)

        return labels

    def get_single_holder_balance(
        self, material_id: UUID, holder_type: str, holder_id: UUID
    ) -> Decimal:
        balances = self.compute_holder_balances(
            material_id=material_id,
            holder_type=holder_type,
            holder_id=holder_id,
        )
        return balances.get((material_id, holder_type, holder_id), Decimal("0.000"))

    def holder_exists(self, holder_type: str, holder_id: UUID) -> bool:
        if holder_type == HolderType.FARMER.value:
            return (
                self.db.scalar(
                    select(Farmer.id).where(Farmer.id == holder_id, Farmer.deleted_at.is_(None))
                )
                is not None
            )
        if holder_type == HolderType.CUSTOMER.value:
            return (
                self.db.scalar(
                    select(Customer.id).where(
                        Customer.id == holder_id, Customer.deleted_at.is_(None)
                    )
                )
                is not None
            )
        if holder_type == HolderType.DRIVER.value:
            return self.db.scalar(select(User.id).where(User.id == holder_id)) is not None
        return False
