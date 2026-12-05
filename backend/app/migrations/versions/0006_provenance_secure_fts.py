"""notes.source_item_id (provenance of notes created from the AI Inbox) and FTS5 secure-delete

Revision ID: 0006_provenance_secure_fts
Revises: 0005_asta
"""

from alembic import op
import sqlalchemy as sa


revision = "0006_provenance_secure_fts"
down_revision = "0005_asta"
branch_labels = None
depends_on = None

FTS_ROW = "COALESCE((SELECT group_concat(value, ' ') FROM json_each(NEW.tags)), '')"


def _notes_triggers() -> None:
    """The notes FTS triggers (same SQL as migration 0001); a table rebuild drops them."""
    insert = (
        "INSERT INTO notes_fts(note_id, title, body, tags) "
        f"VALUES (NEW.id, NEW.title, NEW.body, {FTS_ROW});"
    )
    op.execute(f"CREATE TRIGGER notes_fts_ai AFTER INSERT ON notes BEGIN {insert} END")
    op.execute(
        "CREATE TRIGGER notes_fts_ad AFTER DELETE ON notes BEGIN "
        "DELETE FROM notes_fts WHERE note_id = OLD.id; END"
    )
    op.execute(
        "CREATE TRIGGER notes_fts_au AFTER UPDATE ON notes BEGIN "
        f"DELETE FROM notes_fts WHERE note_id = OLD.id; {insert} END"
    )


def _drop_notes_triggers() -> None:
    for name in ("notes_fts_ai", "notes_fts_ad", "notes_fts_au"):
        op.execute(f"DROP TRIGGER IF EXISTS {name}")


def upgrade() -> None:
    # A table rebuild drops the notes triggers, so they are recreated; the FTS index is unchanged
    # (ids are preserved).
    _drop_notes_triggers()
    with op.batch_alter_table("notes", recreate="always") as batch:
        batch.add_column(sa.Column("source_item_id", sa.String(length=36), nullable=True))
        batch.create_foreign_key(
            "fk_notes_source_item_id",
            "source_items",
            ["source_item_id"],
            ["id"],
            ondelete="SET NULL",
        )
    _notes_triggers()
    # Overwrite deleted index entries inside the FTS5 segments instead of leaving them readable
    # in ``*_fts_data`` (the 0005 migration already did this for ai_memory_fts).
    for fts in ("notes_fts", "documents_fts"):
        op.execute(f"INSERT INTO {fts}({fts}, rank) VALUES('secure-delete', 1)")


def downgrade() -> None:
    for fts in ("notes_fts", "documents_fts"):
        op.execute(f"INSERT INTO {fts}({fts}, rank) VALUES('secure-delete', 0)")
    _drop_notes_triggers()
    with op.batch_alter_table("notes", recreate="always") as batch:
        batch.drop_column("source_item_id")
    _notes_triggers()
