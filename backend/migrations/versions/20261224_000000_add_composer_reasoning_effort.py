"""Add composer reasoning effort to conversations

Revision ID: 0022_composer_reasoning
Revises: 0021_web_search_mode
Create Date: 2026-12-24 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022_composer_reasoning"
down_revision: str | None = "0021_web_search_mode"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "conversations",
        sa.Column("composer_reasoning_effort", sa.String(length=16), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("conversations", "composer_reasoning_effort")
