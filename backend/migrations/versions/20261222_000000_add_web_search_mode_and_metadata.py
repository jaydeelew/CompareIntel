"""Add web search mode and per-message search metadata

Revision ID: 0021_web_search_mode
Revises: 0020_users_created_at_idx
Create Date: 2026-12-22 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0021_web_search_mode"
down_revision: str | None = "0020_users_created_at_idx"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "conversations",
        sa.Column("composer_web_search_mode", sa.String(length=16), nullable=True),
    )
    op.add_column(
        "conversation_messages",
        sa.Column("search_metadata", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("conversation_messages", "search_metadata")
    op.drop_column("conversations", "composer_web_search_mode")
