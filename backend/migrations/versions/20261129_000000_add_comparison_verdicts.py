"""Add comparison_verdicts for Best Response picks

Revision ID: 0018_comparison_verdicts
Revises: 0017_composer_web_search
Create Date: 2026-11-29 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018_comparison_verdicts"
down_revision: str | None = "0017_composer_web_search"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "comparison_verdicts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("comparison_id", sa.String(length=36), nullable=False),
        sa.Column("conversation_id", sa.Integer(), nullable=True),
        sa.Column("turn_index", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("anon_key", sa.String(length=64), nullable=True),
        sa.Column("voter_key", sa.String(length=80), nullable=False),
        sa.Column("is_anonymous", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("category", sa.String(length=64), nullable=True),
        sa.Column("category_source", sa.String(length=32), nullable=True),
        sa.Column("winner_model_id", sa.String(length=255), nullable=True),
        sa.Column("successful_model_ids", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("model_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("counts_for_ranking", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("voter_weight", sa.Float(), nullable=False, server_default="0"),
        sa.Column("selection_changes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("client", sa.String(length=32), nullable=False, server_default="web"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=True),
        sa.ForeignKeyConstraint(["conversation_id"], ["conversations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("comparison_id", "voter_key", name="uq_verdict_comparison_voter"),
    )
    op.create_index("ix_comparison_verdicts_id", "comparison_verdicts", ["id"])
    op.create_index(
        "ix_comparison_verdicts_comparison_id", "comparison_verdicts", ["comparison_id"]
    )
    op.create_index(
        "ix_comparison_verdicts_conversation_id", "comparison_verdicts", ["conversation_id"]
    )
    op.create_index("ix_comparison_verdicts_user_id", "comparison_verdicts", ["user_id"])
    op.create_index("ix_comparison_verdicts_created_at", "comparison_verdicts", ["created_at"])
    op.create_index(
        "ix_verdicts_category_created", "comparison_verdicts", ["category", "created_at"]
    )
    op.create_index("ix_verdicts_winner_model_id", "comparison_verdicts", ["winner_model_id"])
    op.create_index("ix_verdicts_voter_created", "comparison_verdicts", ["voter_key", "created_at"])
    op.create_index(
        "ix_verdicts_conversation_voter",
        "comparison_verdicts",
        ["conversation_id", "voter_key"],
    )
    op.create_index(
        "uq_verdict_one_anon_comparison",
        "comparison_verdicts",
        ["comparison_id"],
        unique=True,
        sqlite_where=sa.text("is_anonymous = 1"),
        postgresql_where=sa.text("is_anonymous IS TRUE"),
    )


def downgrade() -> None:
    op.drop_index("uq_verdict_one_anon_comparison", table_name="comparison_verdicts")
    op.drop_index("ix_verdicts_conversation_voter", table_name="comparison_verdicts")
    op.drop_index("ix_verdicts_voter_created", table_name="comparison_verdicts")
    op.drop_index("ix_verdicts_winner_model_id", table_name="comparison_verdicts")
    op.drop_index("ix_verdicts_category_created", table_name="comparison_verdicts")
    op.drop_index("ix_comparison_verdicts_created_at", table_name="comparison_verdicts")
    op.drop_index("ix_comparison_verdicts_user_id", table_name="comparison_verdicts")
    op.drop_index("ix_comparison_verdicts_conversation_id", table_name="comparison_verdicts")
    op.drop_index("ix_comparison_verdicts_comparison_id", table_name="comparison_verdicts")
    op.drop_index("ix_comparison_verdicts_id", table_name="comparison_verdicts")
    op.drop_table("comparison_verdicts")
