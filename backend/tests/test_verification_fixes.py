"""Regression tests for the "Fix verification (2026-12-05)" sections of docs/security/."""

import sqlite3
import time
from contextlib import closing
from datetime import UTC, datetime
from multiprocessing.context import SpawnProcess

import pytest
import sandbox_helpers as helpers
from util import P, mk_task

from app.ingestion import sandbox
from app.ingestion.base import ImportedEvent, ImportedItem, IngestError
from app.services import data as data_service
from app.services.base import SAFE_STRING_COLUMNS


# ---- 1: the import slot is released when the child cannot be started ----------------------------
def test_slot_is_released_when_the_process_cannot_start(monkeypatch):
    def boom(self):
        raise OSError("cannot spawn")

    with monkeypatch.context() as m:
        m.setattr(SpawnProcess, "start", boom)
        with pytest.raises(OSError, match="cannot spawn"):
            sandbox.run_isolated(helpers.echo, (1,), timeout=5, memory_mb=1024)
    assert sandbox._SLOT.acquire(blocking=False)  # not leaked
    sandbox._SLOT.release()
    assert sandbox.run_isolated(helpers.echo, (2,), timeout=20, memory_mb=1024) == 2


def test_slot_is_released_when_the_pipe_cannot_be_created(monkeypatch):
    class Broken:
        def Pipe(self, *a, **k):  # noqa: N802
            raise OSError("no pipe")

    monkeypatch.setattr(sandbox.mp, "get_context", lambda name: Broken())
    with pytest.raises(OSError, match="no pipe"):
        sandbox.run_isolated(helpers.echo, (1,), timeout=5, memory_mb=1024)
    monkeypatch.undo()
    assert sandbox.run_isolated(helpers.echo, (3,), timeout=20, memory_mb=1024) == 3


# ---- 2: a busy import answers 429 quickly, not after the full timeout ---------------------------
def test_second_import_fails_fast_instead_of_waiting_for_the_timeout():
    assert sandbox._SLOT.acquire(blocking=False)
    try:
        started = time.monotonic()
        with pytest.raises(IngestError) as exc:
            sandbox.run_isolated(helpers.echo, (1,), timeout=30, memory_mb=1024)
        assert exc.value.code == "import_busy" and exc.value.status_code == 429
        assert time.monotonic() - started < 6
    finally:
        sandbox._SLOT.release()


# ---- 3: JSON instead of pickle, size cap, validated rebuild --------------------------------------
def test_child_result_must_be_json_not_a_pickle():
    with pytest.raises(IngestError) as exc:
        sandbox.run_isolated(helpers.echo, ({1, 2},), timeout=20, memory_mb=1024)  # a set
    assert exc.value.code == "parse_failed"
    assert not hasattr(sandbox, "pickle")


def test_oversized_child_message_is_refused(monkeypatch):
    monkeypatch.setattr(sandbox, "MAX_RESULT_BYTES", 1000)
    with pytest.raises(IngestError) as exc:
        sandbox.run_isolated(helpers.echo, ("x" * 100_000,), timeout=20, memory_mb=1024)
    assert exc.value.code == "import_resource_limit"
    monkeypatch.undo()
    assert sandbox.run_isolated(helpers.echo, ("ok",), timeout=20, memory_mb=1024) == "ok"


def test_items_round_trip_through_json_and_are_validated():
    when = datetime(2026, 3, 1, 9, 0, tzinfo=UTC)
    item = ImportedItem(
        kind="event",
        title="Lecture",
        text="body",
        external_id="uid-1",
        mime="text/calendar",
        page_count=2,
        original_created_at=when,
        event=ImportedEvent(title="Lecture", start_at=when, end_at=when, location="Room 1"),
        warnings=("w",),
    )
    back = sandbox.items_from_result([sandbox.item_to_dict(item)])
    assert back == [item]
    good = sandbox.item_to_dict(item)
    for patch in (
        {"kind": "script"},
        {"title": 5},
        {"title": "x" * 20_000},
        {"page_count": "3"},
        {"page_count": True},
        {"truncated": "yes"},
        {"warnings": "w"},
        {"original_created_at": "not a date"},
        {"event": "nope"},
    ):
        with pytest.raises(IngestError) as exc:
            sandbox.items_from_result([{**good, **patch}])
        assert exc.value.code == "parse_failed", patch
    for bad in ("text", [1], {"a": 1}):
        with pytest.raises(IngestError):
            sandbox.items_from_result(bad)


# ---- 4: CPU limit, parent watchdog, freeze_support ----------------------------------------------
def test_child_applies_memory_and_cpu_limits(monkeypatch):
    seen = []
    sent = []

    class Conn:
        def send_bytes(self, b):
            sent.append(b)

        def close(self):
            pass

    monkeypatch.setattr(sandbox, "limit_memory", lambda mb, cpu=None: seen.append((mb, cpu)))
    sandbox._child_main(Conn(), helpers.echo, (5,), 128, 11)
    assert seen == [(128, 11)] and sent == [b'["ok", 5]']


def test_watchdog_exits_when_the_parent_is_gone():
    alive = iter([True, True, False])
    exits = []
    sandbox.watch_parent(lambda: next(alive), interval=0, exit_fn=exits.append)
    assert exits == [3]


def test_run_py_calls_freeze_support():
    from pathlib import Path

    src = (Path(__file__).parent.parent / "run.py").read_text(encoding="utf-8")
    main_guard = src[src.index('if __name__ == "__main__"') :]
    assert "multiprocessing.freeze_support()" in main_guard


# ---- 5: hashes and recurrence rules are not stored in clear in the audit log ---------------
def test_audit_allow_list_excludes_hashes_and_recurrence_rules():
    assert not {"content_hash", "sha256", "recurrence_rule"} & SAFE_STRING_COLUMNS


# ---- 6: backup inspection: signature first, private copy, quoted identifiers ---------------
def test_schema_signature_is_checked_before_any_data_query(client, settings):
    name = client.post(f"{P}/data/backups").json()["name"]
    with closing(sqlite3.connect(settings.data_dir / "backups" / name)) as con:
        con.execute("DROP TABLE alembic_version")  # a data query would fail as backup_corrupt
        con.commit()
    r = client.post(f"{P}/data/restore", json={"backup_name": name, "confirm": True})
    assert r.status_code == 409 and r.json()["error"]["code"] == "backup_schema_mismatch"


def test_restore_works_from_a_private_copy_and_leaves_none_behind(client, settings):
    mk_task(client, title="before")
    name = client.post(f"{P}/data/backups").json()["name"]
    mk_task(client, title="after")
    r = client.post(f"{P}/data/restore", json={"backup_name": name, "confirm": True})
    assert r.status_code == 200, r.text
    assert client.get(f"{P}/tasks").json()["total"] == 1
    assert not list(settings.data_dir.glob(".restore-*"))


def test_schema_signature_quotes_identifiers():
    with closing(sqlite3.connect(":memory:")) as con:
        con.execute("CREATE TABLE t (x TEXT)")
        con.execute('CREATE INDEX "a\'b""c" ON t (x)')
        sig = data_service._schema_of(con)
    weird = "a'b" + chr(34) + "c"
    assert ("indexes", "t", ((weird, 0, "c", 0, ("x",)),)) in sig
