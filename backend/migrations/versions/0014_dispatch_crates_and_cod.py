"""Add crate tracking, COD amounts on delivery_stops, and cancellation_reason on delivery_routes.

Revision ID: 0014_dispatch_crates_and_cod
Revises: 0013_farmer_products_mapping
Create Date: 2026-12-26 01:55:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_dispatch_crates_and_cod"
down_revision: str | None = "0013_farmer_products_mapping"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("delivery_routes") as batch_op:
        batch_op.add_column(sa.Column("cancellation_reason", sa.Text(), nullable=True))

    with op.batch_alter_table("delivery_stops") as batch_op:
        batch_op.add_column(
            sa.Column(
                "crates_dispatched",
                sa.Integer(),
                nullable=False,
                server_default="0",
            )
        )
        batch_op.add_column(
            sa.Column(
                "crates_returned",
                sa.Integer(),
                nullable=False,
                server_default="0",
            )
        )
        batch_op.add_column(
            sa.Column(
                "cod_expected_amount",
                sa.Numeric(precision=14, scale=2),
                nullable=False,
                server_default="0.00",
            )
        )
        batch_op.add_column(
            sa.Column(
                "cod_collected_amount",
                sa.Numeric(precision=14, scale=2),
                nullable=False,
                server_default="0.00",
            )
        )
        batch_op.create_check_constraint(
            "crates_dispatched_non_negative", "crates_dispatched >= 0"
        )
        batch_op.create_check_constraint("crates_returned_non_negative", "crates_returned >= 0")
        batch_op.create_check_constraint("cod_expected_non_negative", "cod_expected_amount >= 0")
        batch_op.create_check_constraint("cod_collected_non_negative", "cod_collected_amount >= 0")


def downgrade() -> None:
    with op.batch_alter_table("delivery_stops") as batch_op:
        batch_op.drop_constraint("cod_collected_non_negative", type_="check")
        batch_op.drop_constraint("cod_expected_non_negative", type_="check")
        batch_op.drop_constraint("crates_returned_non_negative", type_="check")
        batch_op.drop_constraint("crates_dispatched_non_negative", type_="check")
        batch_op.drop_column("cod_collected_amount")
        batch_op.drop_column("cod_expected_amount")
        batch_op.drop_column("crates_returned")
        batch_op.drop_column("crates_dispatched")

    with op.batch_alter_table("delivery_routes") as batch_op:
        batch_op.drop_column("cancellation_reason")
