"""Add auth_attempt_windows and scheduler_leases tables (ASL-Eats parity).

Revision ID: 0022_rate_limit_and_leases
Revises: 0021_timestamp_server_defaults
Create Date: 2026-12-26 18:15:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022_rate_limit_and_leases"
down_revision: str | None = "0021_timestamp_server_defaults"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "auth_attempt_windows",
        sa.Column("key_hash", sa.String(length=64), primary_key=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.Integer(), nullable=False),
    )
    op.create_index(
        "ix_auth_attempt_windows_expires_at",
        "auth_attempt_windows",
        ["expires_at"],
    )

    op.create_table(
        "scheduler_leases",
        sa.Column("lease_name", sa.String(length=80), primary_key=True),
        sa.Column("owner_id", sa.String(length=120), nullable=False),
        sa.Column("expires_at", sa.Integer(), nullable=False),
    )
    op.create_index(
        "ix_scheduler_leases_expires_at",
        "scheduler_leases",
        ["expires_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_scheduler_leases_expires_at", table_name="scheduler_leases")
    op.drop_table("scheduler_leases")
    op.drop_index("ix_auth_attempt_windows_expires_at", table_name="auth_attempt_windows")
    op.drop_table("auth_attempt_windows")
