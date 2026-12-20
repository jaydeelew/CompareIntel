"""Index users.created_at for ops signup counts

Revision ID: 0020_users_created_at_idx
Revises: 0019_verdict_classifier
Create Date: 2026-12-07 00:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "0020_users_created_at_idx"
down_revision: str | None = "0019_verdict_classifier"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_users_created_at", "users", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_users_created_at", table_name="users")
