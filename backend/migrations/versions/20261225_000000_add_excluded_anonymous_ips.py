"""Add excluded anonymous IPs to app settings

Revision ID: 0023_excluded_anon_ips
Revises: 0022_composer_reasoning
Create Date: 2026-12-25 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0023_excluded_anon_ips"
down_revision: str | None = "0022_composer_reasoning"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "app_settings",
        sa.Column("excluded_anonymous_ips", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("app_settings", "excluded_anonymous_ips")
