"""Migration 0007: calendar_feeds (upgrade from 0006 with data, downgrade, FK behaviour)."""

from datetime import UTC, datetime

from sqlalchemy import inspect, text

from app.db.session import make_engine, run_downgrade, run_migrations

NOW = datetime(2026, 6, 10, tzinfo=UTC).strftime("%Y-%m-%d %H:%M:%S.%f")


def test_0007_adds_calendar_feeds_and_keeps_existing_data(tmp_path):
    engine = make_engine(tmp_path / "m.db")
    run_migrations(engine, "0006_provenance_secure_fts")
    assert "calendar_feeds" not in inspect(engine).get_table_names()
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO workspaces (id, name, created_at, updated_at) "
                "VALUES ('w1', 'W', :t, :t)"
            ),
            {"t": NOW},
        )
        conn.execute(
            text(
                "INSERT INTO sources (id, workspace_id, adapter, display_name, status, "
                "created_at, updated_at) VALUES ('s1', 'w1', 'ics', 'x', 'ready', :t, :t)"
            ),
            {"t": NOW},
        )
    run_migrations(engine)
    insp = inspect(engine)
    cols = {c["name"] for c in insp.get_columns("calendar_feeds")}
    assert {"url_hash", "host", "etag", "last_modified", "next_fetch_at", "source_id"} <= cols
    assert "url" not in cols  # the address is a secret: it lives in the keychain, not here
    assert {i["name"] for i in insp.get_indexes("calendar_feeds")} >= {
        "ix_calendar_feeds_workspace_id"
    }
    with engine.begin() as conn:
        assert conn.execute(text("SELECT count(*) FROM sources")).scalar() == 1  # data kept
        conn.execute(
            text(
                "INSERT INTO calendar_feeds (id, workspace_id, label, host, url_hash, source_id, "
                "status, interval_minutes, consecutive_failures, items_imported, created_at, "
                "updated_at) VALUES ('f1', 'w1', 'L', 'h', 'hash', 's1', 'active', 60, 0, 0, "
                ":t, :t)"
            ),
            {"t": NOW},
        )
        conn.execute(text("DELETE FROM sources WHERE id='s1'"))  # ON DELETE SET NULL
        assert conn.execute(text("SELECT source_id FROM calendar_feeds")).scalar() is None
    engine.dispose()


def test_0007_feed_urls_are_unique_per_workspace_and_downgrade_is_clean(tmp_path):
    import pytest
    from sqlalchemy.exc import IntegrityError

    engine = make_engine(tmp_path / "d.db")
    run_migrations(engine)
    row = (
        "INSERT INTO calendar_feeds (id, workspace_id, label, host, url_hash, status, "
        "interval_minutes, consecutive_failures, items_imported, created_at, updated_at) "
        "VALUES (:id, 'w1', 'L', 'h', 'same', 'active', 60, 0, 0, :t, :t)"
    )
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO workspaces (id, name, created_at, updated_at) VALUES ('w1','W',:t,:t)"
            ),
            {"t": NOW},
        )
        conn.execute(text(row), {"id": "a", "t": NOW})
    with pytest.raises(IntegrityError), engine.begin() as conn:
        conn.execute(text(row), {"id": "b", "t": NOW})
    run_downgrade(engine, "0006_provenance_secure_fts")
    assert "calendar_feeds" not in inspect(engine).get_table_names()
    assert "sources" in inspect(engine).get_table_names()
    run_migrations(engine)
    assert "calendar_feeds" in inspect(engine).get_table_names()
    engine.dispose()
