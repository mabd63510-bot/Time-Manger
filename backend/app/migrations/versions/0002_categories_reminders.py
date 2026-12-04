"""categories and reminders

Revision ID: 0002_categories_reminders
Revises: 0001_initial

Adds the Category entity (semantic color token, optional icon) and Reminders, links tasks and
events to categories (``category_id``; the legacy ``category`` text column stays and mirrors the
category name) and backfills one category per distinct existing category string.

SQLite note: ``run_migrations`` turns foreign-key enforcement off while migrating (rebuilding a
parent table with enforcement on would cascade-delete child rows) and verifies
``foreign_key_check`` before committing.
"""

import uuid
from datetime import UTC, datetime

from alembic import op
import sqlalchemy as sa


revision = "0002_categories_reminders"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

TOKENS = [f"category-{i}" for i in range(1, 9)]


def _stamped() -> list[sa.Column]:
    return [
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "categories",
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("color_token", sa.String(length=32), nullable=False),
        sa.Column("icon", sa.String(length=32), nullable=True),
        *_stamped(),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("workspace_id", "name", name="uq_category_name"),
    )
    op.create_index("ix_categories_workspace_id", "categories", ["workspace_id"])

    op.create_table(
        "reminders",
        sa.Column("target_type", sa.String(length=16), nullable=False),
        sa.Column("target_id", sa.String(length=36), nullable=False),
        sa.Column("offset_minutes", sa.Integer(), nullable=True),
        sa.Column("remind_at", sa.DateTime(), nullable=True),
        sa.Column("channel", sa.String(length=12), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("snoozed_until", sa.DateTime(), nullable=True),
        sa.Column("dismissed_at", sa.DateTime(), nullable=True),
        *_stamped(),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_reminders_workspace_id", "reminders", ["workspace_id"])
    op.create_index("ix_reminders_target", "reminders", ["target_type", "target_id"])
    op.create_index("ix_reminders_ws_status", "reminders", ["workspace_id", "status"])

    for table in ("tasks", "calendar_events"):
        with op.batch_alter_table(table) as batch:
            batch.add_column(sa.Column("category_id", sa.String(length=36), nullable=True))
            batch.create_foreign_key(
                f"fk_{table}_category_id",
                "categories",
                ["category_id"],
                ["id"],
                ondelete="SET NULL",
            )
            batch.create_index(f"ix_{table}_category_id", ["category_id"])

    _backfill()


def _backfill() -> None:
    """One category per (workspace, distinct existing category string); link the rows."""
    bind = op.get_bind()
    now = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S.%f")  # as SQLAlchemy stores it
    rows = bind.execute(
        sa.text(
            "SELECT workspace_id, category FROM tasks WHERE category IS NOT NULL AND category <> '' "
            "UNION SELECT workspace_id, category FROM calendar_events "
            "WHERE category IS NOT NULL AND category <> '' ORDER BY 1, 2"
        )
    ).fetchall()
    counters: dict[str, int] = {}
    for ws_id, name in rows:
        n = counters.get(ws_id, 0)
        counters[ws_id] = n + 1
        bind.execute(
            sa.text(
                "INSERT INTO categories (id, workspace_id, name, color_token, icon, created_at, "
                "updated_at) VALUES (:id, :ws, :name, :tok, NULL, :now, :now)"
            ),
            {"id": str(uuid.uuid4()), "ws": ws_id, "name": name, "tok": TOKENS[n % 8], "now": now},
        )
    for table in ("tasks", "calendar_events"):
        bind.execute(
            sa.text(
                f"UPDATE {table} SET category_id = (SELECT c.id FROM categories c "
                f"WHERE c.workspace_id = {table}.workspace_id AND c.name = {table}.category) "
                f"WHERE category IS NOT NULL AND category <> ''"
            )
        )


def downgrade() -> None:
    for table in ("tasks", "calendar_events"):
        with op.batch_alter_table(table) as batch:
            batch.drop_index(f"ix_{table}_category_id")
            batch.drop_column("category_id")
    op.drop_table("reminders")
    op.drop_table("categories")
