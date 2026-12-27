"""Add unified packing_tasks and packing_task_items tables.

Revision ID: 0018_packing_tasks
Revises: 0017_packaging_materials
Create Date: 2026-12-26 11:50:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018_packing_tasks"
down_revision: str | None = "0017_packaging_materials"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "packing_tasks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("task_code", sa.String(length=24), nullable=False),
        sa.Column("packing_location_type", sa.String(length=24), nullable=False, server_default="farm"),
        sa.Column("farmer_id", sa.Uuid(), nullable=True),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("purchase_order_id", sa.Uuid(), nullable=True),
        sa.Column("assigned_to_user_id", sa.Uuid(), nullable=True),
        sa.Column("scheduled_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column("packing_notes", sa.String(length=1000), nullable=True),
        sa.Column("cancellation_reason", sa.String(length=500), nullable=True),
        sa.Column("materials_issued_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("packed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "packing_location_type IN ('farm', 'central_store')",
            name="ck_packing_tasks_location_type_valid",
        ),
        sa.ForeignKeyConstraint(["farmer_id"], ["farmers.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["purchase_order_id"], ["purchase_orders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["assigned_to_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("task_code", name="uq_packing_tasks_task_code"),
    )
    op.create_index("ix_packing_tasks_task_code", "packing_tasks", ["task_code"])
    op.create_index("ix_packing_tasks_packing_location_type", "packing_tasks", ["packing_location_type"])
    op.create_index("ix_packing_tasks_farmer_id", "packing_tasks", ["farmer_id"])
    op.create_index("ix_packing_tasks_order_id", "packing_tasks", ["order_id"])
    op.create_index("ix_packing_tasks_purchase_order_id", "packing_tasks", ["purchase_order_id"])
    op.create_index("ix_packing_tasks_assigned_to_user_id", "packing_tasks", ["assigned_to_user_id"])
    op.create_index("ix_packing_tasks_scheduled_date", "packing_tasks", ["scheduled_date"])
    op.create_index("ix_packing_tasks_status", "packing_tasks", ["status"])
    op.create_index("ix_packing_tasks_deleted_at", "packing_tasks", ["deleted_at"])

    op.create_table(
        "packing_task_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("order_item_id", sa.Uuid(), nullable=True),
        sa.Column("packaging_material_id", sa.Uuid(), nullable=True),
        sa.Column("product_name_snapshot", sa.String(length=150), nullable=False),
        sa.Column("hindi_name_snapshot", sa.String(length=150), nullable=False),
        sa.Column("unit", sa.String(length=24), nullable=False),
        sa.Column("target_quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("pack_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("weight_per_pack", sa.Numeric(12, 3), nullable=True),
        sa.Column("pack_label", sa.String(length=120), nullable=True),
        sa.Column("expected_material_qty", sa.Numeric(12, 3), nullable=False, server_default="0.000"),
        sa.Column("material_used_qty", sa.Numeric(12, 3), nullable=True),
        sa.Column("packed_qty_confirmed", sa.Numeric(12, 3), nullable=True),
        sa.Column("instructions", sa.String(length=300), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("target_quantity > 0", name="ck_packing_task_items_target_qty_positive"),
        sa.CheckConstraint("pack_count >= 1", name="ck_packing_task_items_pack_count_positive"),
        sa.CheckConstraint(
            "expected_material_qty >= 0",
            name="ck_packing_task_items_expected_mat_non_negative",
        ),
        sa.ForeignKeyConstraint(["task_id"], ["packing_tasks.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["order_item_id"], ["order_items.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["packaging_material_id"], ["packaging_materials.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_packing_task_items_task_id", "packing_task_items", ["task_id"])
    op.create_index("ix_packing_task_items_product_id", "packing_task_items", ["product_id"])
    op.create_index(
        "ix_packing_task_items_packaging_material_id",
        "packing_task_items",
        ["packaging_material_id"],
    )


def downgrade() -> None:
    op.drop_table("packing_task_items")
    op.drop_table("packing_tasks")
