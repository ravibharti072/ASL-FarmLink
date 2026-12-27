"""Add server_default=now() to created_at/updated_at on packaging, packing, and employee tables.

Revision ID: 0021_timestamp_server_defaults
Revises: 0020_add_missing_sequences
Create Date: 2026-12-26 12:22:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0021_timestamp_server_defaults"
down_revision: str | None = "0020_add_missing_sequences"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLES_BOTH = (
    "packaging_materials",
    "packing_tasks",
    "packing_task_items",
    "employees",
)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in _TABLES_BOTH:
            op.alter_column(table, "created_at", server_default=sa.func.now())
            op.alter_column(table, "updated_at", server_default=sa.func.now())
        op.alter_column("packaging_movements", "created_at", server_default=sa.func.now())
        # Reset empty employee sequence so the first record gets EMP-00001
        op.execute(
            "SELECT setval('seq_employee_code', 1, false) "
            "WHERE NOT EXISTS (SELECT 1 FROM employees)"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in _TABLES_BOTH:
            op.alter_column(table, "created_at", server_default=None)
            op.alter_column(table, "updated_at", server_default=None)
        op.alter_column("packaging_movements", "created_at", server_default=None)
