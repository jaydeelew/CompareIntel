"""Store verdict categories on conversations and anonymous votes

Revision ID: 0019_verdict_classifier
Revises: 0018_comparison_verdicts
Create Date: 2026-11-30 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019_verdict_classifier"
down_revision: str | None = "0018_comparison_verdicts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("conversations", sa.Column("category", sa.String(length=64), nullable=True))
    op.add_column(
        "conversations", sa.Column("category_source", sa.String(length=32), nullable=True)
    )
    op.add_column("conversations", sa.Column("category_confidence", sa.Float(), nullable=True))
    op.add_column(
        "conversations", sa.Column("classifier_version", sa.String(length=32), nullable=True)
    )
    op.add_column(
        "comparison_verdicts", sa.Column("category_confidence", sa.Float(), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("comparison_verdicts", "category_confidence")
    op.drop_column("conversations", "classifier_version")
    op.drop_column("conversations", "category_confidence")
    op.drop_column("conversations", "category_source")
    op.drop_column("conversations", "category")
