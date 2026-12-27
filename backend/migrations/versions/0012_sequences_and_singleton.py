"""Add company_settings singleton constraint and PostgreSQL code sequences.

Revision ID: 0012_sequences_and_singleton
Revises: 0011_security_integrity
Create Date: 2026-12-25 16:50:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

revision: str = "0012_sequences_and_singleton"
down_revision: str | None = "0011_security_integrity"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PG_SEQUENCES: tuple[tuple[str, str, str], ...] = (
    ("seq_invoice_number", "invoices", "invoice_number"),
    ("seq_payout_number", "farmer_payouts", "payout_number"),
    ("seq_route_code", "delivery_routes", "route_code"),
    ("seq_order_number", "orders", "order_number"),
    ("seq_po_number", "purchase_orders", "po_number"),
    ("seq_product_code", "products", "product_code"),
    ("seq_farmer_code", "farmers", "farmer_code"),
    ("seq_customer_code", "customers", "customer_code"),
)


def upgrade() -> None:
    # 1. Singleton guard on company_settings
    with op.batch_alter_table("company_settings") as batch_op:
        batch_op.add_column(
            sa.Column(
                "is_singleton",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            )
        )
        batch_op.create_unique_constraint("uq_company_settings_is_singleton", ["is_singleton"])
        batch_op.create_check_constraint("is_singleton_true", "is_singleton = true")

    # 2. PostgreSQL sequences for collision-free document/entity numbering
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for seq_name, table_name, col_name in _PG_SEQUENCES:
            if context.is_offline_mode():
                start_at = 1
            else:
                max_suffix = (
                    bind.execute(
                        sa.text(
                            f"SELECT COALESCE(MAX(CAST(substring({col_name} FROM '([0-9]+)$') "  # noqa: S608
                            f"AS BIGINT)), 0) FROM {table_name} "
                            f"WHERE {col_name} ~ '-[0-9]+$'"
                        )
                    ).scalar()
                    or 0
                )
                start_at = max(1, int(max_suffix) + 1)
            op.execute(
                sa.text(
                    f"CREATE SEQUENCE IF NOT EXISTS {seq_name} START WITH {start_at} INCREMENT BY 1"
                )
            )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for seq_name, _table_name, _col_name in _PG_SEQUENCES:
            op.execute(sa.text(f"DROP SEQUENCE IF EXISTS {seq_name}"))

    with op.batch_alter_table("company_settings") as batch_op:
        batch_op.drop_constraint("is_singleton_true", type_="check")
        batch_op.drop_constraint("uq_company_settings_is_singleton", type_="unique")
        batch_op.drop_column("is_singleton")
