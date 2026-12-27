"""Repository for Farmer, FarmerPaymentDetail, and FarmerProduceAvailability."""

from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.farmer import (
    Farmer,
    FarmerPaymentDetail,
    FarmerProduceAvailability,
    FarmerProduct,
    FarmerStatus,
)
from app.models.product import Product


class FarmerRepository:
    """SQLAlchemy 2.x data access for farmer management."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def generate_next_code(self) -> str:
        """Generate sequential auto-generated farmer ID (e.g., FRM-00001)."""
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_farmer_code",
            prefix="FRM",
            model_cls=Farmer,
            column_name="farmer_code",
        )

    def get_by_id(self, farmer_id: UUID) -> Farmer | None:
        return self.db.scalar(
            select(Farmer)
            .options(
                selectinload(Farmer.payment_detail),
                selectinload(Farmer.produce_availabilities),
            )
            .where(Farmer.id == farmer_id, Farmer.deleted_at.is_(None))
        )

    def get_by_mobile(self, mobile: str) -> Farmer | None:
        return self.db.scalar(
            select(Farmer).where(Farmer.mobile_number == mobile, Farmer.deleted_at.is_(None))
        )

    def create(self, farmer: Farmer, payment: FarmerPaymentDetail | None = None) -> Farmer:
        self.db.add(farmer)
        self.db.flush()
        if payment is not None:
            payment.farmer_id = farmer.id
            self.db.add(payment)
            self.db.flush()
        return farmer

    def list_farmers(
        self,
        *,
        search: str | None = None,
        status: str | None = None,
        district: str | None = None,
        product_ids: list[UUID] | None = None,
        scoped_ids: set[UUID] | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[tuple[Farmer, int, int]], int]:
        from app.core.security import escape_like

        if scoped_ids is not None and not scoped_ids:
            return [], 0
        stmt = select(Farmer).where(Farmer.deleted_at.is_(None))
        count_stmt = select(func.count(Farmer.id)).where(Farmer.deleted_at.is_(None))

        if scoped_ids is not None:
            stmt = stmt.where(Farmer.id.in_(scoped_ids))
            count_stmt = count_stmt.where(Farmer.id.in_(scoped_ids))

        if product_ids:
            unique_product_ids = list(dict.fromkeys(product_ids))
            matching_farmer_subq = (
                select(FarmerProduct.farmer_id)
                .where(
                    FarmerProduct.product_id.in_(unique_product_ids),
                    FarmerProduct.is_active.is_(True),
                )
                .group_by(FarmerProduct.farmer_id)
                .having(
                    func.count(func.distinct(FarmerProduct.product_id)) == len(unique_product_ids)
                )
            )
            stmt = stmt.where(Farmer.id.in_(matching_farmer_subq))
            count_stmt = count_stmt.where(Farmer.id.in_(matching_farmer_subq))

        if search:
            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                Farmer.farmer_code.ilike(pat, escape="\\"),
                Farmer.full_name.ilike(pat, escape="\\"),
                Farmer.mobile_number.ilike(pat, escape="\\"),
                Farmer.village.ilike(pat, escape="\\"),
                Farmer.district.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if status:
            stmt = stmt.where(Farmer.status == status)
            count_stmt = count_stmt.where(Farmer.status == status)

        if district:
            d_pat = f"%{escape_like(district.strip())}%"
            stmt = stmt.where(Farmer.district.ilike(d_pat, escape="\\"))
            count_stmt = count_stmt.where(Farmer.district.ilike(d_pat, escape="\\"))

        total = int(self.db.scalar(count_stmt) or 0)
        farmers = list(
            self.db.scalars(
                stmt.order_by(Farmer.farmer_code.asc()).offset(offset).limit(limit)
            ).all()
        )
        if not farmers:
            return [], total

        farmer_ids = [f.id for f in farmers]
        count_rows = self.db.execute(
            select(
                FarmerProduceAvailability.farmer_id,
                func.count(FarmerProduceAvailability.id),
            )
            .where(FarmerProduceAvailability.farmer_id.in_(farmer_ids))
            .group_by(FarmerProduceAvailability.farmer_id)
        ).all()
        avail_counts = {farmer_id: int(count) for farmer_id, count in count_rows}

        product_count_rows = self.db.execute(
            select(
                FarmerProduct.farmer_id,
                func.count(FarmerProduct.id),
            )
            .where(
                FarmerProduct.farmer_id.in_(farmer_ids),
                FarmerProduct.is_active.is_(True),
            )
            .group_by(FarmerProduct.farmer_id)
        ).all()
        product_counts = {farmer_id: int(count) for farmer_id, count in product_count_rows}

        return (
            [(f, avail_counts.get(f.id, 0), product_counts.get(f.id, 0)) for f in farmers],
            total,
        )

    def get_summary_counts(self) -> tuple[int, int, int, int]:
        total = int(
            self.db.scalar(select(func.count(Farmer.id)).where(Farmer.deleted_at.is_(None))) or 0
        )
        active = int(
            self.db.scalar(
                select(func.count(Farmer.id)).where(
                    Farmer.deleted_at.is_(None),
                    Farmer.status == FarmerStatus.ACTIVE.value,
                )
            )
            or 0
        )
        inactive = total - active
        avail_total = int(
            self.db.scalar(select(func.count(FarmerProduceAvailability.id))) or 0
        )
        return total, active, inactive, avail_total

    def search_global(
        self, query: str, limit: int = 8, *, scoped_ids: set[UUID] | None = None
    ) -> list[Farmer]:
        from app.core.security import escape_like

        if scoped_ids is not None and not scoped_ids:
            return []
        pat = f"%{escape_like(query.strip())}%"
        stmt = select(Farmer).where(
            Farmer.deleted_at.is_(None),
            or_(
                Farmer.farmer_code.ilike(pat, escape="\\"),
                Farmer.full_name.ilike(pat, escape="\\"),
                Farmer.mobile_number.ilike(pat, escape="\\"),
                Farmer.village.ilike(pat, escape="\\"),
                Farmer.district.ilike(pat, escape="\\"),
            ),
        )
        if scoped_ids is not None:
            stmt = stmt.where(Farmer.id.in_(scoped_ids))
        return list(
            self.db.scalars(stmt.order_by(Farmer.full_name.asc()).limit(limit)).all()
        )

    def get_availability_by_id(
        self, farmer_id: UUID, availability_id: UUID
    ) -> FarmerProduceAvailability | None:
        return self.db.scalar(
            select(FarmerProduceAvailability).where(
                FarmerProduceAvailability.id == availability_id,
                FarmerProduceAvailability.farmer_id == farmer_id,
            )
        )

    def list_availability(self, farmer_id: UUID) -> list[FarmerProduceAvailability]:
        return list(
            self.db.scalars(
                select(FarmerProduceAvailability)
                .where(FarmerProduceAvailability.farmer_id == farmer_id)
                .order_by(FarmerProduceAvailability.availability_date.desc())
            ).all()
        )

    def add_availability(
        self, item: FarmerProduceAvailability
    ) -> FarmerProduceAvailability:
        self.db.add(item)
        self.db.flush()
        return item

    def delete_availability(self, item: FarmerProduceAvailability) -> None:
        self.db.delete(item)
        self.db.flush()

    def list_supplied_products(self, farmer_id: UUID) -> list[tuple[FarmerProduct, Product]]:
        rows = self.db.execute(
            select(FarmerProduct, Product)
            .join(Product, FarmerProduct.product_id == Product.id)
            .where(
                FarmerProduct.farmer_id == farmer_id,
                FarmerProduct.is_active.is_(True),
                Product.deleted_at.is_(None),
            )
            .order_by(Product.name.asc())
        ).all()
        return [(r[0], r[1]) for r in rows]

    def ensure_supplied_product(
        self,
        farmer_id: UUID,
        product_id: UUID,
        created_by: UUID | None = None,
    ) -> FarmerProduct:
        existing = self.db.scalar(
            select(FarmerProduct).where(
                FarmerProduct.farmer_id == farmer_id,
                FarmerProduct.product_id == product_id,
            )
        )
        if existing is not None:
            if not existing.is_active:
                existing.is_active = True
                self.db.flush()
            return existing
        link = FarmerProduct(
            farmer_id=farmer_id,
            product_id=product_id,
            is_active=True,
            created_by=created_by,
        )
        self.db.add(link)
        self.db.flush()
        return link

    def remove_supplied_product(self, farmer_id: UUID, product_id: UUID) -> bool:
        existing = self.db.scalar(
            select(FarmerProduct).where(
                FarmerProduct.farmer_id == farmer_id,
                FarmerProduct.product_id == product_id,
            )
        )
        if existing is None:
            return False
        self.db.delete(existing)
        self.db.flush()
        return True

    def sync_supplied_products(
        self,
        farmer_id: UUID,
        product_ids: list[UUID],
        created_by: UUID | None = None,
    ) -> list[tuple[FarmerProduct, Product]]:
        target_set = set(product_ids)
        existing_rows = list(
            self.db.scalars(
                select(FarmerProduct).where(FarmerProduct.farmer_id == farmer_id)
            ).all()
        )
        existing_by_product = {row.product_id: row for row in existing_rows}

        for prod_id, row in existing_by_product.items():
            if prod_id not in target_set:
                self.db.delete(row)
            elif not row.is_active:
                row.is_active = True

        for prod_id in target_set:
            if prod_id not in existing_by_product:
                self.db.add(
                    FarmerProduct(
                        farmer_id=farmer_id,
                        product_id=prod_id,
                        is_active=True,
                        created_by=created_by,
                    )
                )

        self.db.flush()
        return self.list_supplied_products(farmer_id)
