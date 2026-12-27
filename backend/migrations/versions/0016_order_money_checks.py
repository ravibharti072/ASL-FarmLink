"""Add non-negative monetary CHECK constraints on orders table.

Revision ID: 0016_order_money_checks
Revises: 0015_merge_heads
Create Date: 2026-12-26 02:12:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0016_order_money_checks"
down_revision: str | None = "0015_merge_heads"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("orders") as batch_op:
        batch_op.create_check_constraint("subtotal_non_negative", "subtotal_amount >= 0")
        batch_op.create_check_constraint("discount_non_negative", "discount_amount >= 0")
        batch_op.create_check_constraint("delivery_non_negative", "delivery_charges >= 0")
        batch_op.create_check_constraint("total_non_negative", "total_amount >= 0")


def downgrade() -> None:
    with op.batch_alter_table("orders") as batch_op:
        batch_op.drop_constraint("total_non_negative", type_="check")
        batch_op.drop_constraint("delivery_non_negative", type_="check")
        batch_op.drop_constraint("discount_non_negative", type_="check")
        batch_op.drop_constraint("subtotal_non_negative", type_="check")
