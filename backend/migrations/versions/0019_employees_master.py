"""Add employees master table (partner, staff, driver) with optional linked_user_id.

Revision ID: 0019_employees_master
Revises: 0018_packing_tasks
Create Date: 2026-12-26 12:08:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019_employees_master"
down_revision: str | None = "0018_packing_tasks"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "employees",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_code", sa.String(length=24), nullable=False),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("mobile_number", sa.String(length=20), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("employee_type", sa.String(length=24), nullable=False, server_default="staff"),
        sa.Column("designation", sa.String(length=120), nullable=True),
        sa.Column("department", sa.String(length=120), nullable=True),
        sa.Column("joining_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
        sa.Column("notes", sa.String(length=500), nullable=True),
        sa.Column("linked_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "employee_type IN ('partner', 'staff', 'driver')",
            name="ck_employees_employee_type_valid",
        ),
        sa.CheckConstraint(
            "status IN ('active', 'inactive', 'exited')",
            name="ck_employees_status_valid",
        ),
        sa.ForeignKeyConstraint(["linked_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("employee_code", name="uq_employees_employee_code"),
        sa.UniqueConstraint("mobile_number", name="uq_employees_mobile_number"),
        sa.UniqueConstraint("linked_user_id", name="uq_employees_linked_user_id"),
    )
    op.create_index("ix_employees_employee_code", "employees", ["employee_code"])
    op.create_index("ix_employees_full_name", "employees", ["full_name"])
    op.create_index("ix_employees_mobile_number", "employees", ["mobile_number"])
    op.create_index("ix_employees_email", "employees", ["email"])
    op.create_index("ix_employees_employee_type", "employees", ["employee_type"])
    op.create_index("ix_employees_status", "employees", ["status"])
    op.create_index("ix_employees_deleted_at", "employees", ["deleted_at"])


def downgrade() -> None:
    op.drop_table("employees")
