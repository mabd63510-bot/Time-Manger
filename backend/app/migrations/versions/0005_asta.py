"""ASTA: retrieval memory (+FTS5), conversations, pending confirmations and AI metrics

Revision ID: 0005_asta
Revises: 0004_ingestion
"""

from alembic import op
import sqlalchemy as sa


revision = "0005_asta"
down_revision = "0004_ingestion"
branch_labels = None
depends_on = None


def _scoped() -> list[sa.Column]:
    return [
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    ]


def _scoped_constraints() -> list[sa.schema.SchemaItem]:
    return [
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    ]


def upgrade() -> None:
    op.create_table(
        "ai_memory_items",
        sa.Column("rowid", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("source", sa.Text(), nullable=True),
        sa.Column("origin", sa.Text(), server_default="user", nullable=False),
        sa.Column("metadata", sa.Text(), server_default="{}", nullable=False),
        sa.Column("created_at", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.Text(), nullable=False),
        sa.Column("embedding", sa.LargeBinary(), nullable=True),
        sa.Column("embedding_model", sa.Text(), nullable=True),
        sa.Column("embedding_dim", sa.Integer(), nullable=True),
        sa.PrimaryKeyConstraint("rowid"),
        sa.UniqueConstraint("id"),
        sqlite_autoincrement=True,
    )
    op.create_index("ix_ai_memory_kind", "ai_memory_items", ["kind"])
    op.execute(
        "CREATE VIRTUAL TABLE ai_memory_fts USING fts5("
        "text, tokenize = 'unicode61 remove_diacritics 2')"
    )
    # Overwrite deleted index data instead of leaving it in old segments.
    op.execute("INSERT INTO ai_memory_fts(ai_memory_fts, rank) VALUES('secure-delete', 1)")

    op.create_table(
        "ai_conversations",
        *_scoped(),
        sa.Column("tainted", sa.Boolean(), nullable=False),
        *_scoped_constraints(),
    )
    op.create_index("ix_ai_conversations_workspace_id", "ai_conversations", ["workspace_id"])

    op.create_table(
        "ai_pending_actions",
        *_scoped(),
        sa.Column("tool", sa.String(length=60), nullable=False),
        sa.Column("tier", sa.String(length=12), nullable=False),
        sa.Column("arguments", sa.JSON(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("reasons", sa.JSON(), nullable=False),
        sa.Column("targets", sa.JSON(), nullable=False),
        sa.Column("conversation_id", sa.String(length=36), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        *_scoped_constraints(),
    )
    op.create_index("ix_ai_pending_actions_workspace_id", "ai_pending_actions", ["workspace_id"])
    op.create_index("ix_ai_pending_conv", "ai_pending_actions", ["conversation_id"])

    op.create_table(
        "ai_metrics",
        *_scoped(),
        sa.Column("provider", sa.String(length=30), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=False),
        sa.Column("operation", sa.String(length=40), nullable=False),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False),
        sa.Column("completion_tokens", sa.Integer(), nullable=False),
        sa.Column("latency_ms", sa.Float(), nullable=False),
        sa.Column("ttft_ms", sa.Float(), nullable=True),
        sa.Column("error_kind", sa.String(length=30), nullable=True),
        sa.Column("at", sa.DateTime(), nullable=False),
        *_scoped_constraints(),
    )
    op.create_index("ix_ai_metrics_workspace_id", "ai_metrics", ["workspace_id"])


def downgrade() -> None:
    op.drop_table("ai_metrics")
    op.drop_table("ai_pending_actions")
    op.drop_table("ai_conversations")
    op.execute("DROP TABLE IF EXISTS ai_memory_fts")
    op.drop_table("ai_memory_items")
