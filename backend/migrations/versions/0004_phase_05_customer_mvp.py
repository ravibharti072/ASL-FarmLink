"""Phase 05 Customer Management (MVP) table.

Revision ID: 0004_phase_05_customer_mvp
Revises: 0003_phase_03_system
Create Date: 2026-12-07 07:45:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_phase_05_customer_mvp"
down_revision: str | Sequence[str] | None = "0003_phase_03_system"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "customers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("customer_code", sa.String(length=24), nullable=False),
        sa.Column("business_name", sa.String(length=200), nullable=False),
        sa.Column("contact_person_name", sa.String(length=150), nullable=False),
        sa.Column("mobile_number", sa.String(length=20), nullable=False),
        sa.Column("alternate_mobile_number", sa.String(length=20), nullable=True),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("customer_type", sa.String(length=32), nullable=False),
        sa.Column("delivery_address", sa.String(length=500), nullable=False),
        sa.Column("gps_location", sa.String(length=120), nullable=True),
        sa.Column("gstin", sa.String(length=20), nullable=True),
        sa.Column("preferred_ordering_method", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("notes", sa.String(length=1000), nullable=True),
        sa.Column("preferred_delivery_time", sa.String(length=64), nullable=True),
        sa.Column("delivery_instructions", sa.String(length=500), nullable=True),
        sa.Column("preferred_payment_method", sa.String(length=24), nullable=False),
        sa.Column("payment_terms", sa.String(length=24), nullable=False),
        sa.Column("credit_limit", sa.Numeric(precision=14, scale=2), nullable=True),
        sa.Column("payment_due_days", sa.Integer(), nullable=True),
        sa.Column("linked_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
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
            ["linked_user_id"],
            ["users.id"],
            name=op.f("fk_customers_linked_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_customers")),
        sa.UniqueConstraint("customer_code", name=op.f("uq_customers_customer_code")),
        sa.UniqueConstraint("linked_user_id", name=op.f("uq_customers_linked_user_id")),
        sa.UniqueConstraint("mobile_number", name=op.f("uq_customers_mobile_number")),
    )
    op.create_index(
        op.f("ix_customers_business_name"), "customers", ["business_name"], unique=False
    )
    op.create_index(
        op.f("ix_customers_customer_code"), "customers", ["customer_code"], unique=True
    )
    op.create_index(
        op.f("ix_customers_customer_type"), "customers", ["customer_type"], unique=False
    )
    op.create_index(op.f("ix_customers_deleted_at"), "customers", ["deleted_at"], unique=False)
    op.create_index(op.f("ix_customers_email"), "customers", ["email"], unique=False)
    op.create_index(op.f("ix_customers_gstin"), "customers", ["gstin"], unique=False)
    op.create_index(
        op.f("ix_customers_mobile_number"), "customers", ["mobile_number"], unique=True
    )
    op.create_index(op.f("ix_customers_status"), "customers", ["status"], unique=False)


def downgrade() -> None:
    op.drop_table("customers")
