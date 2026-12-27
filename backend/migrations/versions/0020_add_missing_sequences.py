"""Add PostgreSQL sequences for packaging_materials, packing_tasks, and employees.

Revision ID: 0020_add_missing_sequences
Revises: 0019_employees_master
Create Date: 2026-12-26 12:18:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0020_add_missing_sequences"
down_revision: str | None = "0019_employees_master"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_SEQUENCES = (
    "seq_packaging_material_code",
    "seq_packing_task_code",
    "seq_employee_code",
)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for seq_name in _SEQUENCES:
            op.execute(f"CREATE SEQUENCE IF NOT EXISTS {seq_name} START 1")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for seq_name in _SEQUENCES:
            op.execute(f"DROP SEQUENCE IF EXISTS {seq_name}")
