"""Add farmer_products mapping table and backfill from produce availabilities.

Revision ID: 0013_farmer_products_mapping
Revises: 0012_sequences_and_singleton
Create Date: 2026-12-26 01:25:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013_farmer_products_mapping"
down_revision: str | None = "0012_sequences_and_singleton"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "farmer_products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("farmer_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["farmer_id"], ["farmers.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("farmer_id", "product_id", name="uq_farmer_product"),
    )
    op.create_index("ix_farmer_products_farmer_id", "farmer_products", ["farmer_id"])
    op.create_index("ix_farmer_products_product_id", "farmer_products", ["product_id"])
    op.create_index("ix_farmer_products_is_active", "farmer_products", ["is_active"])

    # Backfill distinct (farmer_id, product_id) pairs from existing produce availabilities
    # that reference valid existing farmers and products.
    bind = op.get_bind()
    dialect = bind.dialect.name
    if dialect == "postgresql":
        op.execute(
            """
            INSERT INTO farmer_products (id, farmer_id, product_id, is_active, created_at, updated_at)
            SELECT DISTINCT ON (fpa.farmer_id, fpa.product_id)
                gen_random_uuid(),
                fpa.farmer_id,
                fpa.product_id,
                TRUE,
                NOW(),
                NOW()
            FROM farmer_produce_availabilities fpa
            INNER JOIN farmers f ON f.id = fpa.farmer_id
            INNER JOIN products p ON p.id = fpa.product_id
            WHERE fpa.product_id IS NOT NULL
            ON CONFLICT (farmer_id, product_id) DO NOTHING
            """
        )


def downgrade() -> None:
    op.drop_index("ix_farmer_products_is_active", table_name="farmer_products")
    op.drop_index("ix_farmer_products_product_id", table_name="farmer_products")
    op.drop_index("ix_farmer_products_farmer_id", table_name="farmer_products")
    op.drop_table("farmer_products")
