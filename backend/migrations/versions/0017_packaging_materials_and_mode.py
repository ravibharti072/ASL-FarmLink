"""Add packaging_materials, packaging_movements ledger, and default_packing_mode.

Revision ID: 0017_packaging_materials
Revises: 0016_order_money_checks
Create Date: 2026-12-26 11:45:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017_packaging_materials"
down_revision: str | None = "0016_order_money_checks"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Add default_packing_mode to company_settings
    with op.batch_alter_table("company_settings") as batch_op:
        batch_op.add_column(
            sa.Column(
                "default_packing_mode",
                sa.String(length=24),
                nullable=False,
                server_default="farm",
            )
        )
        batch_op.create_check_constraint(
            "ck_company_settings_packing_mode",
            "default_packing_mode IN ('farm', 'central_store')",
        )

    # 2. Create packaging_materials master table
    op.create_table(
        "packaging_materials",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("material_code", sa.String(length=24), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("hindi_name", sa.String(length=150), nullable=False),
        sa.Column("material_type", sa.String(length=24), nullable=False, server_default="returnable"),
        sa.Column("unit", sa.String(length=24), nullable=False, server_default="piece"),
        sa.Column("stock_on_hand", sa.Numeric(12, 3), nullable=False, server_default="0.000"),
        sa.Column("reorder_level", sa.Numeric(12, 3), nullable=False, server_default="0.000"),
        sa.Column("unit_cost", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("default_capacity_qty", sa.Numeric(12, 3), nullable=True),
        sa.Column("capacity_unit", sa.String(length=24), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("notes", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("stock_on_hand >= 0", name="ck_packaging_materials_stock_non_negative"),
        sa.CheckConstraint("reorder_level >= 0", name="ck_packaging_materials_reorder_non_negative"),
        sa.CheckConstraint("unit_cost >= 0", name="ck_packaging_materials_unit_cost_non_negative"),
        sa.CheckConstraint(
            "default_capacity_qty IS NULL OR default_capacity_qty > 0",
            name="ck_packaging_materials_capacity_positive",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("material_code", name="uq_packaging_materials_code"),
        sa.UniqueConstraint("name", name="uq_packaging_materials_name"),
    )
    op.create_index("ix_packaging_materials_material_code", "packaging_materials", ["material_code"])
    op.create_index("ix_packaging_materials_name", "packaging_materials", ["name"])
    op.create_index("ix_packaging_materials_hindi_name", "packaging_materials", ["hindi_name"])
    op.create_index("ix_packaging_materials_material_type", "packaging_materials", ["material_type"])
    op.create_index("ix_packaging_materials_is_active", "packaging_materials", ["is_active"])
    op.create_index("ix_packaging_materials_deleted_at", "packaging_materials", ["deleted_at"])

    # 3. Create immutable packaging_movements holder ledger
    op.create_table(
        "packaging_movements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("material_id", sa.Uuid(), nullable=False),
        sa.Column("movement_type", sa.String(length=32), nullable=False),
        sa.Column("quantity", sa.Numeric(12, 3), nullable=False),
        sa.Column("unit", sa.String(length=24), nullable=False),
        sa.Column("from_holder_type", sa.String(length=24), nullable=False),
        sa.Column("from_holder_id", sa.Uuid(), nullable=True),
        sa.Column("to_holder_type", sa.String(length=24), nullable=False),
        sa.Column("to_holder_id", sa.Uuid(), nullable=True),
        sa.Column("reference_type", sa.String(length=48), nullable=True),
        sa.Column("reference_id", sa.String(length=64), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("performed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.String(length=64), nullable=True),
        sa.CheckConstraint("quantity > 0", name="ck_packaging_movements_qty_positive"),
        sa.ForeignKeyConstraint(["material_id"], ["packaging_materials.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["performed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_packaging_movements_material_id", "packaging_movements", ["material_id"])
    op.create_index("ix_packaging_movements_movement_type", "packaging_movements", ["movement_type"])
    op.create_index("ix_packaging_movements_from_holder_type", "packaging_movements", ["from_holder_type"])
    op.create_index("ix_packaging_movements_from_holder_id", "packaging_movements", ["from_holder_id"])
    op.create_index("ix_packaging_movements_to_holder_type", "packaging_movements", ["to_holder_type"])
    op.create_index("ix_packaging_movements_to_holder_id", "packaging_movements", ["to_holder_id"])


def downgrade() -> None:
    op.drop_table("packaging_movements")
    op.drop_table("packaging_materials")
    with op.batch_alter_table("company_settings") as batch_op:
        batch_op.drop_constraint("ck_company_settings_packing_mode", type_="check")
        batch_op.drop_column("default_packing_mode")
