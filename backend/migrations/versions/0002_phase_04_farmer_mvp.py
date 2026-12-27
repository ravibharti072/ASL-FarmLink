"""Phase 04 Farmer Management (MVP) tables.

Revision ID: 0002_phase_04_farmer_mvp
Revises: 0001_phase_02_auth_rbac
Create Date: 2026-12-07 07:10:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_phase_04_farmer_mvp"
down_revision: str | Sequence[str] | None = "0001_phase_02_auth_rbac"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "farmers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("farmer_code", sa.String(length=24), nullable=False),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("mobile_number", sa.String(length=20), nullable=False),
        sa.Column("alternate_mobile_number", sa.String(length=20), nullable=True),
        sa.Column("village", sa.String(length=120), nullable=False),
        sa.Column("district", sa.String(length=120), nullable=False),
        sa.Column("pickup_address", sa.String(length=500), nullable=False),
        sa.Column("preferred_communication", sa.String(length=24), nullable=False),
        sa.Column("preferred_language", sa.String(length=8), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("notes", sa.String(length=1000), nullable=True),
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
            name=op.f("fk_farmers_linked_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_farmers")),
        sa.UniqueConstraint("farmer_code", name=op.f("uq_farmers_farmer_code")),
        sa.UniqueConstraint("linked_user_id", name=op.f("uq_farmers_linked_user_id")),
        sa.UniqueConstraint("mobile_number", name=op.f("uq_farmers_mobile_number")),
    )
    op.create_index(op.f("ix_farmers_deleted_at"), "farmers", ["deleted_at"], unique=False)
    op.create_index(op.f("ix_farmers_district"), "farmers", ["district"], unique=False)
    op.create_index(op.f("ix_farmers_farmer_code"), "farmers", ["farmer_code"], unique=True)
    op.create_index(op.f("ix_farmers_full_name"), "farmers", ["full_name"], unique=False)
    op.create_index(op.f("ix_farmers_mobile_number"), "farmers", ["mobile_number"], unique=True)
    op.create_index(op.f("ix_farmers_status"), "farmers", ["status"], unique=False)
    op.create_index(op.f("ix_farmers_village"), "farmers", ["village"], unique=False)

    op.create_table(
        "farmer_payment_details",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("farmer_id", sa.Uuid(), nullable=False),
        sa.Column("account_holder_name", sa.String(length=150), nullable=True),
        sa.Column("bank_account_number", sa.String(length=40), nullable=True),
        sa.Column("ifsc_code", sa.String(length=20), nullable=True),
        sa.Column("upi_id", sa.String(length=100), nullable=True),
        sa.Column("preferred_payment_method", sa.String(length=24), nullable=True),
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
            ["farmer_id"],
            ["farmers.id"],
            name=op.f("fk_farmer_payment_details_farmer_id_farmers"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_farmer_payment_details")),
        sa.UniqueConstraint("farmer_id", name=op.f("uq_farmer_payment_details_farmer_id")),
    )

    op.create_table(
        "farmer_produce_availabilities",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("farmer_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("product_name", sa.String(length=150), nullable=False),
        sa.Column("available_quantity", sa.Numeric(precision=12, scale=3), nullable=False),
        sa.Column("unit", sa.String(length=24), nullable=False),
        sa.Column("expected_purchase_price", sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column("availability_date", sa.Date(), nullable=False),
        sa.Column("notes", sa.String(length=500), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["farmer_id"],
            ["farmers.id"],
            name=op.f("fk_farmer_produce_availabilities_farmer_id_farmers"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_farmer_produce_availabilities")),
    )
    op.create_index(
        op.f("ix_farmer_produce_availabilities_availability_date"),
        "farmer_produce_availabilities",
        ["availability_date"],
        unique=False,
    )
    op.create_index(
        op.f("ix_farmer_produce_availabilities_farmer_id"),
        "farmer_produce_availabilities",
        ["farmer_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_farmer_produce_availabilities_product_id"),
        "farmer_produce_availabilities",
        ["product_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_farmer_produce_availabilities_product_name"),
        "farmer_produce_availabilities",
        ["product_name"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_table("farmer_produce_availabilities")
    op.drop_table("farmer_payment_details")
    op.drop_table("farmers")
