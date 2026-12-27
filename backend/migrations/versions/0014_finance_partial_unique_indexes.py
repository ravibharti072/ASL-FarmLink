"""Add partial unique indexes on active invoices(order_id) and farmer_payouts(purchase_order_id).

Revision ID: 0014_finance_partial_unique
Revises: 0013_farmer_products_mapping
Create Date: 2026-12-26 01:48:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_finance_partial_unique"
down_revision: str | None = "0013_farmer_products_mapping"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "uq_invoices_active_order_id",
        "invoices",
        ["order_id"],
        unique=True,
        postgresql_where=sa.text("order_id IS NOT NULL AND status <> 'cancelled'"),
        sqlite_where=sa.text("order_id IS NOT NULL AND status <> 'cancelled'"),
    )
    op.create_index(
        "uq_farmer_payouts_active_po_id",
        "farmer_payouts",
        ["purchase_order_id"],
        unique=True,
        postgresql_where=sa.text("purchase_order_id IS NOT NULL AND status <> 'cancelled'"),
        sqlite_where=sa.text("purchase_order_id IS NOT NULL AND status <> 'cancelled'"),
    )


def downgrade() -> None:
    op.drop_index("uq_farmer_payouts_active_po_id", table_name="farmer_payouts")
    op.drop_index("uq_invoices_active_order_id", table_name="invoices")
