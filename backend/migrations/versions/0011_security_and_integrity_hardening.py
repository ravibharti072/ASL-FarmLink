"""Security & data integrity hardening: CHECK constraints, widened margin column, indexes.

Revision ID: 0011_security_integrity
Revises: 0010_phase_15_18_launch_modules
Create Date: 2026-12-25 16:15:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_security_integrity"
down_revision: str | None = "0010_phase_15_18_launch_modules"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Widen contribution_margin_percent to avoid PostgreSQL NumericValueOutOfRange on steep losses
    with op.batch_alter_table("product_prices") as batch_op:
        batch_op.alter_column(
            "contribution_margin_percent",
            existing_type=sa.Numeric(precision=7, scale=2),
            type_=sa.Numeric(precision=10, scale=2),
            existing_nullable=True,
        )

    # CHECK constraints (short unprefixed names — NAMING_CONVENTION prepends ck_<table>_)
    with op.batch_alter_table("inventory_items") as batch_op:
        batch_op.create_check_constraint("qty_non_negative", "quantity_on_hand >= 0")
        batch_op.create_check_constraint("reserved_non_negative", "reserved_quantity >= 0")
        batch_op.create_check_constraint(
            "reserved_lte_on_hand", "reserved_quantity <= quantity_on_hand"
        )

    with op.batch_alter_table("stock_movements") as batch_op:
        batch_op.create_check_constraint("qty_positive", "quantity > 0")

    with op.batch_alter_table("delivery_stops") as batch_op:
        batch_op.create_check_constraint("sequence_positive", "stop_sequence >= 1")

    with op.batch_alter_table("invoices") as batch_op:
        batch_op.create_check_constraint("total_non_negative", "total_amount >= 0")
        batch_op.create_check_constraint("paid_non_negative", "amount_paid >= 0")
        batch_op.create_check_constraint("paid_lte_total", "amount_paid <= total_amount")

    with op.batch_alter_table("customer_payments") as batch_op:
        batch_op.create_check_constraint("amount_positive", "amount > 0")

    with op.batch_alter_table("farmer_payouts") as batch_op:
        batch_op.create_check_constraint("amount_positive", "amount > 0")

    with op.batch_alter_table("farmer_ledger_entries") as batch_op:
        batch_op.create_check_constraint("amount_positive", "amount > 0")

    # Missing indexes declared on SQLAlchemy models
    op.create_index("ix_orders_deleted_at", "orders", ["deleted_at"])
    op.create_index("ix_purchase_orders_deleted_at", "purchase_orders", ["deleted_at"])
    op.create_index(
        "ix_whatsapp_messages_related_po_id", "whatsapp_messages", ["related_po_id"]
    )
    op.create_index(
        "ix_whatsapp_messages_related_order_id", "whatsapp_messages", ["related_order_id"]
    )

    # Payout maker-checker audit columns
    with op.batch_alter_table("farmer_payouts") as batch_op:
        batch_op.add_column(sa.Column("created_by_user_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("paid_by_user_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key(
            "fk_farmer_payouts_created_by_user_id_users",
            "users",
            ["created_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_farmer_payouts_paid_by_user_id_users",
            "users",
            ["paid_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("farmer_payouts") as batch_op:
        batch_op.drop_constraint("fk_farmer_payouts_paid_by_user_id_users", type_="foreignkey")
        batch_op.drop_constraint("fk_farmer_payouts_created_by_user_id_users", type_="foreignkey")
        batch_op.drop_column("paid_by_user_id")
        batch_op.drop_column("created_by_user_id")

    op.drop_index("ix_whatsapp_messages_related_order_id", table_name="whatsapp_messages")
    op.drop_index("ix_whatsapp_messages_related_po_id", table_name="whatsapp_messages")
    op.drop_index("ix_purchase_orders_deleted_at", table_name="purchase_orders")
    op.drop_index("ix_orders_deleted_at", table_name="orders")

    with op.batch_alter_table("farmer_ledger_entries") as batch_op:
        batch_op.drop_constraint("amount_positive", type_="check")
    with op.batch_alter_table("farmer_payouts") as batch_op:
        batch_op.drop_constraint("amount_positive", type_="check")
    with op.batch_alter_table("customer_payments") as batch_op:
        batch_op.drop_constraint("amount_positive", type_="check")
    with op.batch_alter_table("invoices") as batch_op:
        batch_op.drop_constraint("paid_lte_total", type_="check")
        batch_op.drop_constraint("paid_non_negative", type_="check")
        batch_op.drop_constraint("total_non_negative", type_="check")
    with op.batch_alter_table("delivery_stops") as batch_op:
        batch_op.drop_constraint("sequence_positive", type_="check")
    with op.batch_alter_table("stock_movements") as batch_op:
        batch_op.drop_constraint("qty_positive", type_="check")
    with op.batch_alter_table("inventory_items") as batch_op:
        batch_op.drop_constraint("reserved_lte_on_hand", type_="check")
        batch_op.drop_constraint("reserved_non_negative", type_="check")
        batch_op.drop_constraint("qty_non_negative", type_="check")

    with op.batch_alter_table("product_prices") as batch_op:
        batch_op.alter_column(
            "contribution_margin_percent",
            existing_type=sa.Numeric(precision=10, scale=2),
            type_=sa.Numeric(precision=7, scale=2),
            existing_nullable=True,
        )
