"""Merge parallel 0014 migration heads into a single deployment head.

Revision ID: 0015_merge_heads
Revises: 0014_dispatch_crates_and_cod, 0014_finance_partial_unique
Create Date: 2026-12-26 02:05:00.000000
"""

from collections.abc import Sequence

revision: str = "0015_merge_heads"
down_revision: str | Sequence[str] | None = (
    "0014_dispatch_crates_and_cod",
    "0014_finance_partial_unique",
)
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
