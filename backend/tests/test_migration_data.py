"""Upgrades keep existing user data (foreign-key cascades must not fire during rebuilds)."""

from sqlalchemy import text

from app.db.session import make_engine, run_migrations

NOW = "2026-06-01 10:00:00"


def seed_0001(engine) -> None:
    n = {"n": NOW}
    with engine.begin() as c:
        c.execute(
            text(
                "insert into workspaces (id, name, created_at, updated_at) values ('w1','L',:n,:n)"
            ),
            n,
        )
        c.execute(
            text(
                "insert into tasks (id, workspace_id, kind, title, description, priority, category,"
                " status, created_at, updated_at) values "
                "('t1','w1','task','A','','medium','Study','pending',:n,:n), "
                "('t2','w1','task','B','','medium',NULL,'pending',:n,:n)"
            ),
            n,
        )
        c.execute(
            text(
                "insert into work_sessions (id, workspace_id, task_id, start_at, end_at, status,"
                " created_at, updated_at) values ('s1','w1','t1',:n,:n,'planned',:n,:n)"
            ),
            n,
        )
        c.execute(
            text(
                "insert into task_history (id, workspace_id, task_id, field, actor, at,"
                " created_at, updated_at) values ('h1','w1','t1','created','user',:n,:n,:n)"
            ),
            n,
        )
        c.execute(
            text(
                "insert into calendar_events (id, workspace_id, title, description, start_at,"
                " end_at, all_day, is_fixed, category, created_at, updated_at) values "
                "('e1','w1','E','',:n,:n,0,1,'Study',:n,:n), "
                "('e2','w1','F','',:n,:n,0,1,'Social',:n,:n)"
            ),
            n,
        )


def test_upgrade_from_0001_keeps_rows_and_backfills_categories(tmp_path):
    engine = make_engine(tmp_path / "old.db")
    run_migrations(engine, "0001_initial")
    seed_0001(engine)
    run_migrations(engine)
    with engine.connect() as c:
        assert c.execute(text("select count(*) from work_sessions")).scalar() == 1
        assert c.execute(text("select count(*) from task_history")).scalar() == 1
        assert c.execute(text("select count(*) from tasks")).scalar() == 2
        cats = dict(c.execute(text("select name, color_token from categories")).fetchall())
        assert cats == {"Social": "category-1", "Study": "category-2"}
        row = c.execute(
            text("select t.category, c.name from tasks t join categories c on c.id=t.category_id")
        ).fetchall()
        assert row == [("Study", "Study")]
        assert c.execute(text("select category_id from tasks where id='t2'")).scalar() is None
        linked = c.execute(
            text("select count(*) from calendar_events e join categories c on c.id=e.category_id")
        ).scalar()
        assert linked == 2
    engine.dispose()


def test_upgrade_keeps_documents_inbox_and_provenance(tmp_path):
    engine = make_engine(tmp_path / "old2.db")
    run_migrations(engine, "0001_initial")
    n = {"n": NOW}
    with engine.begin() as c:
        c.execute(
            text(
                "insert into workspaces (id, name, created_at, updated_at) values ('w1','L',:n,:n)"
            ),
            n,
        )
        c.execute(
            text(
                "insert into source_items (id, workspace_id, adapter, content_hash, imported_at,"
                " processing_status, created_at, updated_at) values ('si1','w1','manual','h1',:n,"
                "'received',:n,:n)"
            ),
            n,
        )
        c.execute(
            text(
                "insert into documents (id, workspace_id, filename, mime, size_bytes, sha256,"
                " source_item_id, created_at, updated_at) values ('d1','w1','old.pdf','',1,'',"
                "'si1',:n,:n)"
            ),
            n,
        )
        c.execute(
            text(
                "insert into inbox_items (id, workspace_id, source_item_id, classification,"
                " proposed_payload, status, created_at, updated_at) values ('i1','w1','si1',"
                "'task','{}','proposed',:n,:n)"
            ),
            n,
        )
    run_migrations(engine)
    with engine.connect() as c:
        row = c.execute(text("select adapter, kind, text, meta from source_items")).one()
        assert tuple(row) == ("manual", "text", "", "{}")
        assert c.execute(text("select status, evidence from inbox_items")).one() == (
            "pending_review", "{}",
        )  # fmt: skip
        doc = c.execute(text("select filename, extracted_text, truncated from documents")).one()
        assert tuple(doc) == ("old.pdf", "", 0)
        hits = c.execute(text("select doc_id from documents_fts where documents_fts match 'old'"))
        assert hits.fetchall() == [("d1",)]  # existing documents are indexed by the migration
    engine.dispose()


def test_downgrade_to_base_from_head_after_data(tmp_path):
    from app.db.session import run_downgrade

    engine = make_engine(tmp_path / "down.db")
    run_migrations(engine)
    run_downgrade(engine, "0001_initial")
    with engine.connect() as c:
        cols = {r[1] for r in c.execute(text("pragma table_info(tasks)"))}
        assert "category_id" not in cols and "reminders" not in {
            r[0] for r in c.execute(text("select name from sqlite_master"))
        }
    run_migrations(engine)  # and back up again
    engine.dispose()


def test_upgrade_to_0011_moves_the_link_deadline_default_to_the_event_end(tmp_path):
    engine = make_engine(tmp_path / "links.db")
    run_migrations(engine, "0010_task_event_link")
    n = {"n": NOW}
    with engine.begin() as c:
        c.execute(
            text(
                "insert into workspaces (id, name, created_at, updated_at) values"
                " ('w1','L',:n,:n), ('w2','M',:n,:n)"
            ),
            n,
        )
        for ws, minutes in (("w1", 60), ("w2", 1440)):  # the old default, and a chosen value
            c.execute(
                text(
                    "insert into user_preferences (id, workspace_id, timezone, locale, week_start,"
                    " default_slot_minutes, work_start, work_end, work_days, buffer_minutes,"
                    " created_at, updated_at, link_deadline_minutes) values (:id, :ws, 'UTC',"
                    " 'en', 'monday', 30, '09:00', '17:00', '[1,2,3,4,5]', 0, :n, :n, :m)"
                ),
                {"id": f"p-{ws}", "ws": ws, "m": minutes, **n},
            )
    run_migrations(engine)
    with engine.connect() as c:
        rows = {
            r[0]: (r[1], r[2])
            for r in c.execute(
                text(
                    "select workspace_id, link_deadline_anchor, link_deadline_minutes"
                    " from user_preferences"
                )
            )
        }
    assert rows == {"w1": ("end", 0), "w2": ("start", 1440)}


def test_upgrade_to_0012_orders_categories_by_name_and_guesses_icons(tmp_path):
    engine = make_engine(tmp_path / "cats.db")
    run_migrations(engine, "0011_link_deadline_end")
    n = {"n": NOW}
    with engine.begin() as c:
        c.execute(
            text(
                "insert into workspaces (id, name, created_at, updated_at) values ('w1','L',:n,:n)"
            ),
            n,
        )
        for i, (name, icon) in enumerate(
            (("work", None), ("amdocs", None), ("Study", None), ("gym", "star"))
        ):
            c.execute(
                text(
                    "insert into categories (id, workspace_id, name, color_token, icon,"
                    " created_at, updated_at)"
                    " values (:id, 'w1', :name, 'category-1', :icon, :n, :n)"
                ),
                {"id": f"c{i}", "name": name, "icon": icon, **n},
            )
    run_migrations(engine)
    with engine.connect() as c:
        rows = c.execute(
            text("select name, position, icon from categories order by position")
        ).all()
    assert [tuple(r) for r in rows] == [
        ("amdocs", 1, "tag"), ("gym", 2, "star"), ("Study", 3, "book"), ("work", 4, "briefcase"),
    ]  # fmt: skip
