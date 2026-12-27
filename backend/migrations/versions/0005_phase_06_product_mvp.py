"""Phase 06 Product Management (MVP) tables and farmer availability link.

Revision ID: 0005_phase_06_product_mvp
Revises: 0004_phase_05_customer_mvp
Create Date: 2026-12-07 08:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_phase_06_product_mvp"
down_revision: str | Sequence[str] | None = "0004_phase_05_customer_mvp"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "product_categories",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("description", sa.String(length=300), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_categories")),
        sa.UniqueConstraint("name", name=op.f("uq_product_categories_name")),
        sa.UniqueConstraint("slug", name=op.f("uq_product_categories_slug")),
    )
    op.create_index(
        op.f("ix_product_categories_is_active"), "product_categories", ["is_active"], unique=False
    )
    op.create_index(
        op.f("ix_product_categories_slug"), "product_categories", ["slug"], unique=True
    )

    op.create_table(
        "products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("product_code", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("hindi_name", sa.String(length=150), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("base_unit", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("image_url", sa.String(length=500), nullable=True),
        sa.Column("alternative_names", sa.JSON(), nullable=False),
        sa.Column("description", sa.String(length=1000), nullable=True),
        sa.Column("crate_to_base_factor", sa.Numeric(precision=12, scale=3), nullable=True),
        sa.Column("bunch_to_base_factor", sa.Numeric(precision=12, scale=3), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["product_categories.id"],
            name=op.f("fk_products_category_id_product_categories"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_products")),
        sa.UniqueConstraint("name", name=op.f("uq_products_name")),
        sa.UniqueConstraint("product_code", name=op.f("uq_products_product_code")),
    )
    op.create_index(op.f("ix_products_category_id"), "products", ["category_id"], unique=False)
    op.create_index(op.f("ix_products_deleted_at"), "products", ["deleted_at"], unique=False)
    op.create_index(op.f("ix_products_hindi_name"), "products", ["hindi_name"], unique=False)
    op.create_index(op.f("ix_products_name"), "products", ["name"], unique=True)
    op.create_index(op.f("ix_products_product_code"), "products", ["product_code"], unique=True)
    op.create_index(op.f("ix_products_status"), "products", ["status"], unique=False)

    op.create_table(
        "product_prices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("farmer_purchase_price", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("customer_selling_price", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("reference_mandi_price", sa.Numeric(precision=14, scale=2), nullable=True),
        sa.Column("effective_date", sa.Date(), nullable=False),
        sa.Column("is_current", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("created_by", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_product_prices_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_prices")),
    )
    op.create_index(
        op.f("ix_product_prices_effective_date"), "product_prices", ["effective_date"], unique=False
    )
    op.create_index(
        op.f("ix_product_prices_is_current"), "product_prices", ["is_current"], unique=False
    )
    op.create_index(
        op.f("ix_product_prices_product_id"), "product_prices", ["product_id"], unique=False
    )


def downgrade() -> None:
    op.drop_table("product_prices")
    op.drop_table("products")
    op.drop_table("product_categories")
