"""Repository for Customer Management (MVP)."""

from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.customer import Customer, CustomerStatus


class CustomerRepository:
    """SQLAlchemy 2.x data access for commercial customer records."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def generate_next_code(self) -> str:
        """Generate sequential auto-generated customer ID (e.g., CUS-00001)."""
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_customer_code",
            prefix="CUS",
            model_cls=Customer,
            column_name="customer_code",
        )

    def get_by_id(self, customer_id: UUID) -> Customer | None:
        return self.db.scalar(
            select(Customer).where(Customer.id == customer_id, Customer.deleted_at.is_(None))
        )

    def get_by_mobile(self, mobile: str) -> Customer | None:
        return self.db.scalar(
            select(Customer).where(
                Customer.mobile_number == mobile, Customer.deleted_at.is_(None)
            )
        )

    def get_by_gstin(self, gstin: str) -> Customer | None:
        return self.db.scalar(
            select(Customer).where(Customer.gstin == gstin, Customer.deleted_at.is_(None))
        )

    def find_potential_duplicates(
        self,
        *,
        mobile_number: str | None = None,
        business_name: str | None = None,
        gstin: str | None = None,
        exclude_id: UUID | None = None,
    ) -> list[tuple[Customer, str]]:
        matches: dict[UUID, tuple[Customer, str]] = {}

        if mobile_number:
            stmt = select(Customer).where(
                Customer.mobile_number == mobile_number, Customer.deleted_at.is_(None)
            )
            if exclude_id:
                stmt = stmt.where(Customer.id != exclude_id)
            for c in self.db.scalars(stmt).all():
                matches[c.id] = (c, "Same mobile number")

        if gstin:
            stmt = select(Customer).where(
                Customer.gstin == gstin.strip().upper(), Customer.deleted_at.is_(None)
            )
            if exclude_id:
                stmt = stmt.where(Customer.id != exclude_id)
            for c in self.db.scalars(stmt).all():
                matches.setdefault(c.id, (c, "Same GSTIN"))

        if business_name:
            stmt = select(Customer).where(
                func.lower(Customer.business_name) == business_name.strip().lower(),
                Customer.deleted_at.is_(None),
            )
            if exclude_id:
                stmt = stmt.where(Customer.id != exclude_id)
            for c in self.db.scalars(stmt).all():
                matches.setdefault(c.id, (c, "Same business name"))

        return list(matches.values())

    def create(self, customer: Customer) -> Customer:
        self.db.add(customer)
        self.db.flush()
        return customer

    def list_customers(
        self,
        *,
        search: str | None = None,
        customer_type: str | None = None,
        status: str | None = None,
        scoped_ids: set[UUID] | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[Customer], int]:
        from app.core.security import escape_like

        if scoped_ids is not None and not scoped_ids:
            return [], 0
        stmt = select(Customer).where(Customer.deleted_at.is_(None))
        count_stmt = select(func.count(Customer.id)).where(Customer.deleted_at.is_(None))

        if scoped_ids is not None:
            stmt = stmt.where(Customer.id.in_(scoped_ids))
            count_stmt = count_stmt.where(Customer.id.in_(scoped_ids))

        if search:
            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                Customer.customer_code.ilike(pat, escape="\\"),
                Customer.business_name.ilike(pat, escape="\\"),
                Customer.contact_person_name.ilike(pat, escape="\\"),
                Customer.mobile_number.ilike(pat, escape="\\"),
                Customer.email.ilike(pat, escape="\\"),
                Customer.gstin.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if customer_type:
            stmt = stmt.where(Customer.customer_type == customer_type)
            count_stmt = count_stmt.where(Customer.customer_type == customer_type)

        if status:
            stmt = stmt.where(Customer.status == status)
            count_stmt = count_stmt.where(Customer.status == status)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(Customer.customer_code.asc()).offset(offset).limit(limit)
            ).all()
        )
        return items, total

    def get_summary_counts(self) -> tuple[int, int, int]:
        total = int(
            self.db.scalar(select(func.count(Customer.id)).where(Customer.deleted_at.is_(None)))
            or 0
        )
        active = int(
            self.db.scalar(
                select(func.count(Customer.id)).where(
                    Customer.deleted_at.is_(None),
                    Customer.status == CustomerStatus.ACTIVE.value,
                )
            )
            or 0
        )
        return total, active, total - active

    def search_global(
        self, query: str, limit: int = 8, *, scoped_ids: set[UUID] | None = None
    ) -> list[Customer]:
        from app.core.security import escape_like

        if scoped_ids is not None and not scoped_ids:
            return []
        pat = f"%{escape_like(query.strip())}%"
        stmt = select(Customer).where(
            Customer.deleted_at.is_(None),
            or_(
                Customer.customer_code.ilike(pat, escape="\\"),
                Customer.business_name.ilike(pat, escape="\\"),
                Customer.contact_person_name.ilike(pat, escape="\\"),
                Customer.mobile_number.ilike(pat, escape="\\"),
            ),
        )
        if scoped_ids is not None:
            stmt = stmt.where(Customer.id.in_(scoped_ids))
        return list(
            self.db.scalars(stmt.order_by(Customer.business_name.asc()).limit(limit)).all()
        )
