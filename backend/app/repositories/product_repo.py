"""Repository for ProductCategory, Product, and ProductPrice."""

from uuid import UUID

from sqlalchemy import desc, func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.models.farmer import FarmerProduceAvailability
from app.models.product import Product, ProductCategory, ProductPrice

DEFAULT_CATEGORIES: tuple[tuple[str, str, str], ...] = (
    ("Vegetables", "vegetables", "Fresh daily vegetables"),
    ("Fruits", "fruits", "Fresh seasonal and tropical fruits"),
    ("Leafy Vegetables", "leafy-vegetables", "Spinach, coriander, fenugreek, and greens"),
    ("Grains and Pulses", "grains-and-pulses", "Staple grains, millets, and pulses"),
    ("Other", "other", "Herbs, spices, and miscellaneous produce"),
)


class ProductRepository:
    """SQLAlchemy 2.x data access for centralized product catalogue."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def ensure_default_categories(self) -> list[ProductCategory]:
        existing = {c.slug: c for c in self.db.scalars(select(ProductCategory)).all()}
        for name, slug, desc_text in DEFAULT_CATEGORIES:
            if slug not in existing:
                cat = ProductCategory(name=name, slug=slug, description=desc_text, is_active=True)
                self.db.add(cat)
                self.db.flush()
                existing[slug] = cat
        return list(existing.values())

    def list_categories(self, *, active_only: bool = False) -> list[ProductCategory]:
        self.ensure_default_categories()
        stmt = select(ProductCategory)
        if active_only:
            stmt = stmt.where(ProductCategory.is_active.is_(True))
        return list(self.db.scalars(stmt.order_by(ProductCategory.name.asc())).all())

    def get_category_by_id(self, category_id: UUID) -> ProductCategory | None:
        return self.db.scalar(
            select(ProductCategory).where(ProductCategory.id == category_id)
        )

    def get_category_by_name_or_slug(self, value: str) -> ProductCategory | None:
        cleaned = value.strip().lower()
        return self.db.scalar(
            select(ProductCategory).where(
                or_(
                    func.lower(ProductCategory.name) == cleaned,
                    ProductCategory.slug == cleaned,
                )
            )
        )

    def generate_next_code(self) -> str:
        from app.utils.codes import next_prefixed_code

        return next_prefixed_code(
            self.db,
            seq_name="seq_product_code",
            prefix="PRD",
            model_cls=Product,
            column_name="product_code",
        )

    def get_by_id(self, product_id: UUID) -> Product | None:
        return self.db.scalar(
            select(Product)
            .options(selectinload(Product.category), selectinload(Product.prices))
            .where(Product.id == product_id, Product.deleted_at.is_(None))
        )

    def get_by_name(self, name: str) -> Product | None:
        return self.db.scalar(
            select(Product).where(
                func.lower(Product.name) == name.strip().lower(),
                Product.deleted_at.is_(None),
            )
        )

    def find_by_any_name(self, name: str) -> Product | None:
        """Match product by English name, Hindi name, or alternative names."""
        cleaned = name.strip().lower()
        direct = self.db.scalar(
            select(Product).where(
                Product.deleted_at.is_(None),
                or_(
                    func.lower(Product.name) == cleaned,
                    func.lower(Product.hindi_name) == cleaned,
                ),
            )
        )
        if direct is not None:
            return direct
        # Fallback scan for JSON alternative_names across active products
        for p in self.db.scalars(select(Product).where(Product.deleted_at.is_(None))).all():
            if any(alt.strip().lower() == cleaned for alt in (p.alternative_names or [])):
                return p
        return None

    def has_transactional_dependencies(self, product_id: UUID) -> bool:
        avail_count = int(
            self.db.scalar(
                select(func.count(FarmerProduceAvailability.id)).where(
                    FarmerProduceAvailability.product_id == product_id
                )
            )
            or 0
        )
        return avail_count > 0

    def list_products(
        self,
        *,
        search: str | None = None,
        category_id: UUID | None = None,
        status: str | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> tuple[list[Product], int]:
        stmt = (
            select(Product)
            .options(selectinload(Product.category), selectinload(Product.prices))
            .where(Product.deleted_at.is_(None))
        )
        count_stmt = select(func.count(Product.id)).where(Product.deleted_at.is_(None))

        if search:
            from app.core.security import escape_like

            pat = f"%{escape_like(search.strip())}%"
            cond = or_(
                Product.product_code.ilike(pat, escape="\\"),
                Product.name.ilike(pat, escape="\\"),
                Product.hindi_name.ilike(pat, escape="\\"),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if category_id is not None:
            stmt = stmt.where(Product.category_id == category_id)
            count_stmt = count_stmt.where(Product.category_id == category_id)

        if status:
            stmt = stmt.where(Product.status == status)
            count_stmt = count_stmt.where(Product.status == status)

        total = int(self.db.scalar(count_stmt) or 0)
        items = list(
            self.db.scalars(
                stmt.order_by(Product.product_code.asc()).offset(offset).limit(limit)
            ).all()
        )
        return items, total

    def search_global(self, query: str, limit: int = 5) -> list[Product]:
        from app.core.security import escape_like

        pat = f"%{escape_like(query.strip())}%"
        return list(
            self.db.scalars(
                select(Product)
                .where(
                    Product.deleted_at.is_(None),
                    or_(
                        Product.product_code.ilike(pat, escape="\\"),
                        Product.name.ilike(pat, escape="\\"),
                        Product.hindi_name.ilike(pat, escape="\\"),
                    ),
                )
                .order_by(Product.name.asc())
                .limit(limit)
            ).all()
        )

    def add_price(self, price: ProductPrice) -> ProductPrice:
        self.db.execute(
            update(ProductPrice)
            .where(ProductPrice.product_id == price.product_id, ProductPrice.is_current.is_(True))
            .values(is_current=False)
            .execution_options(synchronize_session=False)
        )
        self.db.add(price)
        self.db.flush()
        return price

    def list_prices(self, product_id: UUID) -> list[ProductPrice]:
        return list(
            self.db.scalars(
                select(ProductPrice)
                .where(ProductPrice.product_id == product_id)
                .order_by(desc(ProductPrice.effective_date), desc(ProductPrice.created_at))
            ).all()
        )
