import sqlite3
from datetime import UTC, datetime

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from conftest import make_client
from sqlalchemy import inspect, text
from util import P, mk_event, mk_task

from app.db.models import Base
from app.db.session import alembic_config, make_engine, run_downgrade, run_migrations

EXPECTED_TABLES = {
    "workspaces", "user_profiles", "user_preferences", "tasks", "task_history", "work_sessions",
    "calendar_events", "notes", "documents", "sources", "inbox_items", "source_items",
    "conversations", "conversation_messages", "memories", "audit_logs", "sync_records",
    "categories", "reminders", "import_jobs",
    "ai_memory_items", "ai_conversations", "ai_pending_actions", "ai_metrics",
}  # fmt: skip


def test_restart_keeps_data(settings, clock):
    with make_client(settings, clock) as c1:
        t = mk_task(c1, title="Persisted", deadline_at="2026-06-30T10:00:00Z")
        n = c1.post(f"{P}/notes", json={"title": "N", "body": "שלום עולם"}).json()
        e = mk_event(c1, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z")
        c1.patch(f"{P}/preferences", json={"timezone": "Asia/Jerusalem"})
    # app and engine are disposed; new app on the same data dir
    with make_client(settings, clock) as c2:
        assert c2.get(f"{P}/tasks/{t['id']}").json()["title"] == "Persisted"
        assert c2.get(f"{P}/notes/{n['id']}").json()["body"] == "שלום עולם"
        assert c2.get(f"{P}/events/{e['id']}").status_code == 200
        assert c2.get(f"{P}/preferences").json()["timezone"] == "Asia/Jerusalem"
        found = c2.get(f"{P}/notes", params={"q": "עולם"}).json()["items"]
        assert [x["id"] for x in found] == [n["id"]]  # FTS index survived too
        assert c2.get(f"{P}/audit").json()["total"] >= 4


def test_startup_sweep_marks_missed_and_audits(settings, clock):
    with make_client(settings, clock) as c1:
        t = mk_task(c1, deadline_at="2026-06-11T10:00:00Z")
    clock.set(datetime(2026, 6, 20, tzinfo=UTC))
    with make_client(settings, clock):
        pass  # startup only; no API read
    con = sqlite3.connect(settings.db_path)
    try:
        assert con.execute("select status from tasks where id=?", (t["id"],)).fetchone() == (
            "missed",
        )
        actor = con.execute(
            "select actor from task_history where task_id=? order by rowid desc", (t["id"],)
        ).fetchone()
        assert actor == ("system",)
    finally:
        con.close()


def test_migration_creates_everything_and_matches_models(tmp_path):
    engine = make_engine(tmp_path / "m.db")
    run_migrations(engine)
    run_migrations(engine)  # idempotent
    insp = inspect(engine)
    names = set(insp.get_table_names())
    assert names >= EXPECTED_TABLES and {"notes_fts", "documents_fts", "ai_memory_fts"} <= names
    with engine.connect() as conn:
        head = ScriptDirectory.from_config(alembic_config()).get_current_head()
        assert conn.execute(text("select version_num from alembic_version")).scalar() == head

        def include(obj, name, type_, reflected, compare_to):
            return not (
                type_ == "table"
                and name.startswith(("notes_fts", "documents_fts", "ai_memory_fts"))
            )

        ctx = MigrationContext.configure(conn, opts={"include_object": include})
        assert compare_metadata(ctx, Base.metadata) == []
    engine.dispose()


def test_migration_downgrade_and_reupgrade(tmp_path):
    engine = make_engine(tmp_path / "d.db")
    run_migrations(engine)
    run_downgrade(engine)
    assert "tasks" not in inspect(engine).get_table_names()
    run_migrations(engine)
    assert "notes_fts" in inspect(engine).get_table_names()
    engine.dispose()


def test_naive_datetimes_cannot_be_stored(tmp_path):
    import pytest
    from sqlalchemy.orm import Session

    from app.db.models import Workspace

    engine = make_engine(tmp_path / "n.db")
    run_migrations(engine)
    with Session(engine) as s:
        s.add(Workspace(name="x", created_at=datetime(2026, 1, 1), updated_at=datetime.now(UTC)))  # noqa: DTZ001
        with pytest.raises(Exception, match="Naive"):
            s.commit()
    engine.dispose()
