"""Phase 07 & 08 Market Price Management and Pricing Engine (MVP).

Revision ID: 0006_phase_07_08_pricing_engine
Revises: 0005_phase_06_product_mvp
Create Date: 2026-12-07 13:05:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_phase_07_08_pricing_engine"
down_revision: str | None = "0005_phase_06_product_mvp"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "daily_market_prices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("price_date", sa.Date(), nullable=False),
        sa.Column("farmer_existing_price", sa.Numeric(14, 2), nullable=False),
        sa.Column("mandi_wholesale_price", sa.Numeric(14, 2), nullable=False),
        sa.Column("customer_existing_price", sa.Numeric(14, 2), nullable=False),
        sa.Column("market_name", sa.String(length=150), nullable=False),
        sa.Column(
            "source_type", sa.String(length=40), nullable=False, server_default=sa.text("'manual'")
        ),
        sa.Column("notes", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("created_by", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "product_id", "price_date", name="uq_daily_market_price_product_date"
        ),
    )
    op.create_index("ix_daily_market_prices_product_id", "daily_market_prices", ["product_id"])
    op.create_index("ix_daily_market_prices_price_date", "daily_market_prices", ["price_date"])

    op.create_table(
        "product_pricing_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column(
            "target_farmer_benefit_rs",
            sa.Numeric(14, 2),
            nullable=False,
            server_default=sa.text("0.00"),
        ),
        sa.Column(
            "target_customer_discount_rs",
            sa.Numeric(14, 2),
            nullable=False,
            server_default=sa.text("0.00"),
        ),
        sa.Column(
            "estimated_operating_cost_per_unit",
            sa.Numeric(14, 2),
            nullable=False,
            server_default=sa.text("0.00"),
        ),
        sa.Column(
            "estimated_wastage_percent",
            sa.Numeric(6, 2),
            nullable=False,
            server_default=sa.text("0.00"),
        ),
        sa.Column(
            "min_margin_percent",
            sa.Numeric(6, 2),
            nullable=False,
            server_default=sa.text("10.00"),
        ),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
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
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("product_id"),
    )
    op.create_index("ix_product_pricing_rules_product_id", "product_pricing_rules", ["product_id"])

    with op.batch_alter_table("product_prices") as batch_op:
        batch_op.add_column(
            sa.Column(
                "approval_status",
                sa.String(length=24),
                nullable=False,
                server_default=sa.text("'approved'"),
            )
        )
        batch_op.add_column(sa.Column("approved_by", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(
            sa.Column("farmer_existing_price", sa.Numeric(14, 2), nullable=True)
        )
        batch_op.add_column(
            sa.Column("customer_existing_price", sa.Numeric(14, 2), nullable=True)
        )
        batch_op.add_column(
            sa.Column("operating_cost_per_unit", sa.Numeric(14, 2), nullable=True)
        )
        batch_op.add_column(sa.Column("wastage_percent", sa.Numeric(6, 2), nullable=True))
        batch_op.add_column(sa.Column("min_margin_percent", sa.Numeric(6, 2), nullable=True))
        batch_op.add_column(
            sa.Column("estimated_cost_per_unit", sa.Numeric(14, 2), nullable=True)
        )
        batch_op.add_column(
            sa.Column("contribution_per_unit", sa.Numeric(14, 2), nullable=True)
        )
        batch_op.add_column(
            sa.Column("contribution_margin_percent", sa.Numeric(7, 2), nullable=True)
        )
        batch_op.add_column(
            sa.Column(
                "is_override", sa.Boolean(), nullable=False, server_default=sa.text("false")
            )
        )
        batch_op.add_column(sa.Column("override_reason", sa.String(length=500), nullable=True))
        batch_op.create_index("ix_product_prices_approval_status", ["approval_status"])


def downgrade() -> None:
    with op.batch_alter_table("product_prices") as batch_op:
        batch_op.drop_index("ix_product_prices_approval_status")
        batch_op.drop_column("override_reason")
        batch_op.drop_column("is_override")
        batch_op.drop_column("contribution_margin_percent")
        batch_op.drop_column("contribution_per_unit")
        batch_op.drop_column("estimated_cost_per_unit")
        batch_op.drop_column("min_margin_percent")
        batch_op.drop_column("wastage_percent")
        batch_op.drop_column("operating_cost_per_unit")
        batch_op.drop_column("customer_existing_price")
        batch_op.drop_column("farmer_existing_price")
        batch_op.drop_column("approved_at")
        batch_op.drop_column("approved_by")
        batch_op.drop_column("approval_status")

    op.drop_index("ix_product_pricing_rules_product_id", table_name="product_pricing_rules")
    op.drop_table("product_pricing_rules")
    op.drop_index("ix_daily_market_prices_price_date", table_name="daily_market_prices")
    op.drop_index("ix_daily_market_prices_product_id", table_name="daily_market_prices")
    op.drop_table("daily_market_prices")
