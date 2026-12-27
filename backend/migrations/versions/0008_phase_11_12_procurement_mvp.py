"""Phase 11 & 12 Demand Consolidation and Farmer Procurement (MVP).

Revision ID: 0008_phase_11_12_procurement_mvp
Revises: 0007_phase_09_10_orders_mvp
Create Date: 2026-12-07 13:20:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_phase_11_12_procurement_mvp"
down_revision: str | None = "0007_phase_09_10_orders_mvp"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "procurement_demand_adjustments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("target_date", sa.Date(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("adjusted_quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("adjusted_by", sa.Uuid(), nullable=True),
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
        sa.UniqueConstraint("target_date", "product_id", name="uq_demand_adjustment_date_product"),
    )
    op.create_index(
        "ix_procurement_demand_adjustments_target_date",
        "procurement_demand_adjustments",
        ["target_date"],
    )
    op.create_index(
        "ix_procurement_demand_adjustments_product_id",
        "procurement_demand_adjustments",
        ["product_id"],
    )

    op.create_table(
        "purchase_orders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("po_number", sa.String(length=24), nullable=False),
        sa.Column("farmer_id", sa.Uuid(), nullable=False),
        sa.Column("demand_date", sa.Date(), nullable=False),
        sa.Column(
            "status", sa.String(length=32), nullable=False, server_default=sa.text("'draft'")
        ),
        sa.Column(
            "farmer_response",
            sa.String(length=32),
            nullable=False,
            server_default=sa.text("'awaiting_response'"),
        ),
        sa.Column("response_notes", sa.String(length=500), nullable=True),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expected_collection_date", sa.Date(), nullable=False),
        sa.Column("expected_collection_time", sa.String(length=64), nullable=True),
        sa.Column("pickup_address", sa.String(length=500), nullable=False),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column(
            "is_manual_stock", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("excess_purchase_reason", sa.String(length=500), nullable=True),
        sa.Column("margin_warning", sa.String(length=500), nullable=True),
        sa.Column("notes", sa.String(length=1000), nullable=True),
        sa.Column("cancellation_reason", sa.String(length=500), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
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
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["farmer_id"], ["farmers.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("po_number"),
    )
    op.create_index("ix_purchase_orders_po_number", "purchase_orders", ["po_number"])
    op.create_index("ix_purchase_orders_farmer_id", "purchase_orders", ["farmer_id"])
    op.create_index("ix_purchase_orders_demand_date", "purchase_orders", ["demand_date"])
    op.create_index("ix_purchase_orders_status", "purchase_orders", ["status"])
    op.create_index(
        "ix_purchase_orders_farmer_response", "purchase_orders", ["farmer_response"]
    )
    op.create_index(
        "ix_purchase_orders_expected_collection_date",
        "purchase_orders",
        ["expected_collection_date"],
    )

    op.create_table(
        "purchase_order_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("purchase_order_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("availability_id", sa.Uuid(), nullable=True),
        sa.Column("product_code_snapshot", sa.String(length=24), nullable=False),
        sa.Column("product_name_snapshot", sa.String(length=150), nullable=False),
        sa.Column("hindi_name_snapshot", sa.String(length=150), nullable=False),
        sa.Column("unit", sa.String(length=24), nullable=False),
        sa.Column("required_quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("confirmed_quantity", sa.Numeric(12, 3), nullable=True),
        sa.Column("agreed_purchase_price", sa.Numeric(14, 2), nullable=False),
        sa.Column("line_total", sa.Numeric(14, 2), nullable=False),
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
            ["purchase_order_id"], ["purchase_orders.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["availability_id"], ["farmer_produce_availabilities.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_purchase_order_items_purchase_order_id",
        "purchase_order_items",
        ["purchase_order_id"],
    )
    op.create_index("ix_purchase_order_items_product_id", "purchase_order_items", ["product_id"])
    op.create_index(
        "ix_purchase_order_items_availability_id", "purchase_order_items", ["availability_id"]
    )

    op.create_table(
        "purchase_order_status_history",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("purchase_order_id", sa.Uuid(), nullable=False),
        sa.Column("from_status", sa.String(length=32), nullable=True),
        sa.Column("to_status", sa.String(length=32), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=True),
        sa.Column("changed_by", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("created_by", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(
            ["purchase_order_id"], ["purchase_orders.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_purchase_order_status_history_purchase_order_id",
        "purchase_order_status_history",
        ["purchase_order_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_purchase_order_status_history_purchase_order_id",
        table_name="purchase_order_status_history",
    )
    op.drop_table("purchase_order_status_history")
    op.drop_index("ix_purchase_order_items_availability_id", table_name="purchase_order_items")
    op.drop_index("ix_purchase_order_items_product_id", table_name="purchase_order_items")
    op.drop_index(
        "ix_purchase_order_items_purchase_order_id", table_name="purchase_order_items"
    )
    op.drop_table("purchase_order_items")
    op.drop_index(
        "ix_purchase_orders_expected_collection_date", table_name="purchase_orders"
    )
    op.drop_index("ix_purchase_orders_farmer_response", table_name="purchase_orders")
    op.drop_index("ix_purchase_orders_status", table_name="purchase_orders")
    op.drop_index("ix_purchase_orders_demand_date", table_name="purchase_orders")
    op.drop_index("ix_purchase_orders_farmer_id", table_name="purchase_orders")
    op.drop_index("ix_purchase_orders_po_number", table_name="purchase_orders")
    op.drop_table("purchase_orders")
    op.drop_index(
        "ix_procurement_demand_adjustments_product_id",
        table_name="procurement_demand_adjustments",
    )
    op.drop_index(
        "ix_procurement_demand_adjustments_target_date",
        table_name="procurement_demand_adjustments",
    )
    op.drop_table("procurement_demand_adjustments")
