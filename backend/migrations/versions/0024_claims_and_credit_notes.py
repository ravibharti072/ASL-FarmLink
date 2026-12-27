"""Add quality_claims and credit_notes tables plus numbering sequences.

Revision ID: 0024_claims_and_credit_notes
Revises: 0023_documents
Create Date: 2026-12-27 12:35:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0024_claims_and_credit_notes"
down_revision: str | None = "0023_documents"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "quality_claims",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("claim_number", sa.String(length=32), nullable=False),
        sa.Column("customer_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("invoice_id", sa.Uuid(), nullable=True),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("farmer_id", sa.Uuid(), nullable=True),
        sa.Column("claim_type", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="open"),
        sa.Column("claimed_quantity", sa.Numeric(12, 3), nullable=True),
        sa.Column("unit", sa.String(length=24), nullable=True),
        sa.Column("claimed_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("approved_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("resolution_notes", sa.Text(), nullable=True),
        sa.Column("created_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("resolved_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint("claimed_amount >= 0", name="ck_quality_claims_claimed_non_negative"),
        sa.CheckConstraint("approved_amount >= 0", name="ck_quality_claims_approved_non_negative"),
        sa.CheckConstraint(
            "claim_type IN ('short_supply', 'damaged', 'spoiled', "
            "'wrong_item', 'crate_dispute', 'other')",
            name="ck_quality_claims_type_valid",
        ),
        sa.CheckConstraint(
            "status IN ('open', 'under_review', 'approved', 'rejected', 'resolved')",
            name="ck_quality_claims_status_valid",
        ),
        sa.ForeignKeyConstraint(["customer_id"], ["customers.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["invoice_id"], ["invoices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["farmer_id"], ["farmers.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["resolved_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("claim_number", name="uq_quality_claims_claim_number"),
    )
    op.create_index("ix_quality_claims_claim_number", "quality_claims", ["claim_number"])
    op.create_index("ix_quality_claims_customer_id", "quality_claims", ["customer_id"])
    op.create_index("ix_quality_claims_order_id", "quality_claims", ["order_id"])
    op.create_index("ix_quality_claims_invoice_id", "quality_claims", ["invoice_id"])
    op.create_index("ix_quality_claims_farmer_id", "quality_claims", ["farmer_id"])
    op.create_index("ix_quality_claims_claim_type", "quality_claims", ["claim_type"])
    op.create_index("ix_quality_claims_status", "quality_claims", ["status"])

    op.create_table(
        "credit_notes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("credit_note_number", sa.String(length=32), nullable=False),
        sa.Column("invoice_id", sa.Uuid(), nullable=False),
        sa.Column("customer_id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=True),
        sa.Column("credit_note_date", sa.Date(), nullable=False),
        sa.Column("gst_type", sa.String(length=24), nullable=False),
        sa.Column("taxable_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("tax_rate_percent", sa.Numeric(7, 4), nullable=False, server_default="0.0000"),
        sa.Column("cgst_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("sgst_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("igst_amount", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("total_tax", sa.Numeric(14, 2), nullable=False, server_default="0.00"),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("issued_by_user_id", sa.Uuid(), nullable=True),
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
        sa.CheckConstraint("taxable_amount > 0", name="ck_credit_notes_taxable_positive"),
        sa.CheckConstraint("total_amount > 0", name="ck_credit_notes_total_positive"),
        sa.ForeignKeyConstraint(["invoice_id"], ["invoices.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["customer_id"], ["customers.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["claim_id"], ["quality_claims.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["issued_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("credit_note_number", name="uq_credit_notes_number"),
    )
    op.create_index("ix_credit_notes_credit_note_number", "credit_notes", ["credit_note_number"])
    op.create_index("ix_credit_notes_invoice_id", "credit_notes", ["invoice_id"])
    op.create_index("ix_credit_notes_customer_id", "credit_notes", ["customer_id"])
    op.create_index("ix_credit_notes_claim_id", "credit_notes", ["claim_id"])
    op.create_index("ix_credit_notes_credit_note_date", "credit_notes", ["credit_note_date"])

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("CREATE SEQUENCE IF NOT EXISTS seq_claim_number START 1")
        op.execute("CREATE SEQUENCE IF NOT EXISTS seq_credit_note_number START 1")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP SEQUENCE IF EXISTS seq_credit_note_number")
        op.execute("DROP SEQUENCE IF EXISTS seq_claim_number")
    op.drop_table("credit_notes")
    op.drop_table("quality_claims")
