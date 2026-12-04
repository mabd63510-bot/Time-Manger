"""ingestion framework: import jobs, provenance, documents text + FTS5, inbox workflow

Revision ID: 0004_ingestion
Revises: 0003_scheduling_prefs
"""

from alembic import op
import sqlalchemy as sa


revision = "0004_ingestion"
down_revision = "0003_scheduling_prefs"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "import_jobs",
        sa.Column("adapter", sa.String(length=50), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("label", sa.String(length=300), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("items_total", sa.Integer(), nullable=False),
        sa.Column("items_created", sa.Integer(), nullable=False),
        sa.Column("items_duplicate", sa.Integer(), nullable=False),
        sa.Column("items_failed", sa.Integer(), nullable=False),
        sa.Column("warnings", sa.JSON(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("error_code", sa.String(length=40), nullable=True),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
        sa.Column("workspace_id", sa.String(length=36), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["workspace_id"], ["workspaces.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_import_jobs_workspace_id", "import_jobs", ["workspace_id"])

    with op.batch_alter_table("source_items") as batch:
        batch.add_column(sa.Column("job_id", sa.String(length=36), nullable=True))
        batch.add_column(
            sa.Column("kind", sa.String(length=12), nullable=False, server_default="text")
        )
        batch.add_column(
            sa.Column("title", sa.String(length=300), nullable=False, server_default="")
        )
        batch.add_column(sa.Column("text", sa.Text(), nullable=False, server_default=""))
        batch.add_column(
            sa.Column("meta", sa.JSON(), nullable=False, server_default=sa.text("'{}'"))
        )
        batch.create_foreign_key(
            "fk_source_items_job_id", "import_jobs", ["job_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_index("ix_source_items_job_id", ["job_id"])
        batch.create_index(
            "uq_src_external", ["workspace_id", "adapter", "external_id"], unique=True
        )

    op.add_column(
        "documents", sa.Column("extracted_text", sa.Text(), nullable=False, server_default="")
    )
    op.add_column("documents", sa.Column("page_count", sa.Integer(), nullable=True))
    op.add_column(
        "documents", sa.Column("truncated", sa.Boolean(), nullable=False, server_default=sa.false())
    )

    op.execute("UPDATE inbox_items SET status = 'pending_review' WHERE status = 'proposed'")
    with op.batch_alter_table("inbox_items") as batch:
        batch.alter_column(
            "status",
            existing_type=sa.String(length=12),
            type_=sa.String(length=20),
            existing_nullable=False,
        )
        batch.add_column(sa.Column("document_id", sa.String(length=36), nullable=True))
        batch.add_column(
            sa.Column("evidence", sa.JSON(), nullable=False, server_default=sa.text("'{}'"))
        )
        batch.add_column(sa.Column("dedupe_key", sa.String(length=64), nullable=True))
        batch.add_column(sa.Column("resolved_entity", sa.String(length=20), nullable=True))
        batch.add_column(sa.Column("resolved_id", sa.String(length=36), nullable=True))
        batch.add_column(sa.Column("resolved_at", sa.DateTime(), nullable=True))
        batch.create_foreign_key(
            "fk_inbox_items_document_id",
            "documents",
            ["document_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.create_index("uq_inbox_dedupe", ["workspace_id", "dedupe_key"], unique=True)

    _create_documents_fts()


def _create_documents_fts() -> None:
    """FTS5 index for documents (filename + extracted text), kept in sync by triggers."""
    op.execute(
        "CREATE VIRTUAL TABLE documents_fts USING fts5("
        "doc_id UNINDEXED, filename, extracted_text, "
        "tokenize = 'unicode61 remove_diacritics 2')"
    )
    insert = (
        "INSERT INTO documents_fts(doc_id, filename, extracted_text) "
        "VALUES (NEW.id, NEW.filename, NEW.extracted_text);"
    )
    op.execute(f"CREATE TRIGGER documents_fts_ai AFTER INSERT ON documents BEGIN {insert} END")
    op.execute(
        "CREATE TRIGGER documents_fts_ad AFTER DELETE ON documents BEGIN "
        "DELETE FROM documents_fts WHERE doc_id = OLD.id; END"
    )
    op.execute(
        "CREATE TRIGGER documents_fts_au AFTER UPDATE ON documents BEGIN "
        f"DELETE FROM documents_fts WHERE doc_id = OLD.id; {insert} END"
    )
    op.execute(
        "INSERT INTO documents_fts(doc_id, filename, extracted_text) "
        "SELECT id, filename, extracted_text FROM documents"
    )


def downgrade() -> None:
    for trigger in ("documents_fts_ai", "documents_fts_ad", "documents_fts_au"):
        op.execute(f"DROP TRIGGER IF EXISTS {trigger}")
    op.execute("DROP TABLE IF EXISTS documents_fts")
    with op.batch_alter_table("inbox_items") as batch:
        batch.drop_index("uq_inbox_dedupe")
        for col in (
            "resolved_at",
            "resolved_id",
            "resolved_entity",
            "dedupe_key",
            "evidence",
            "document_id",
        ):
            batch.drop_column(col)
    with op.batch_alter_table("documents") as batch:
        for col in ("truncated", "page_count", "extracted_text"):
            batch.drop_column(col)
    with op.batch_alter_table("source_items") as batch:
        batch.drop_index("uq_src_external")
        batch.drop_index("ix_source_items_job_id")
        for col in ("meta", "text", "title", "kind", "job_id"):
            batch.drop_column(col)
    op.drop_table("import_jobs")
