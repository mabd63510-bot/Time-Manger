import io
import json
import sqlite3
import zipfile
from contextlib import closing
from datetime import UTC, datetime, timedelta

from conftest import make_client
from util import P, mk_event, mk_task

from app.db.session import head_revision

PHRASE = "DELETE ALL MY DATA"


def seed(client) -> dict:
    cat = client.post(f"{P}/categories", json={"name": "Study"}).json()
    task = mk_task(client, title="Quarterly essay", category_id=cat["id"])
    note = client.post(f"{P}/notes", json={"title": "N", "body": "שלום עולם"}).json()
    event = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z")
    client.post(
        f"{P}/imports/files",
        params={"filename": "plan.txt"},
        content=b"Plan 2026-07-01 budget",
        headers={"Content-Type": "application/octet-stream"},
    )
    return {"cat": cat, "task": task, "note": note, "event": event}


# ---- export -----------------------------------------------------------------------------
def test_export_is_a_json_zip_without_secrets(client, settings):
    seeded = seed(client)
    token = client.headers["Authorization"].removeprefix("Bearer ")
    r = client.get(f"{P}/data/export")
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    assert (
        "attachment" in r.headers["content-disposition"]
        and r.headers["cache-control"] == "no-store"
    )
    zf = zipfile.ZipFile(io.BytesIO(r.content))
    names = set(zf.namelist())
    assert {"manifest.json", "data/tasks.json", "data/notes.json", "data/documents.json"} <= names
    manifest = json.loads(zf.read("manifest.json"))
    assert manifest["schema_version"] == head_revision() and manifest["format"] == 1
    assert manifest["tables"]["tasks"] == 1 and manifest["tables"]["categories"] == 1
    tasks = json.loads(zf.read("data/tasks.json"))
    assert tasks[0]["title"] == "Quarterly essay" and tasks[0]["category_id"] == seeded["cat"]["id"]
    assert json.loads(zf.read("data/notes.json"))[0]["body"] == "שלום עולם"
    docs = json.loads(zf.read("data/documents.json"))
    assert "budget" in docs[0]["extracted_text"]
    everything = b"".join(zf.read(n) for n in names)
    assert token.encode() not in everything
    assert b"session-token" not in everything and b"Bearer" not in everything
    assert not any("fts" in n or "alembic" in n for n in names)
    audit = client.get(f"{P}/audit", params={"action": "workspace.export"}).json()
    assert audit["total"] == 1 and "Quarterly" not in json.dumps(audit)


# ---- backups ----------------------------------------------------------------------------
def test_backup_uses_online_api_and_never_overwrites(client, settings):
    seed(client)
    b1 = client.post(f"{P}/data/backups")
    assert b1.status_code == 201, b1.text
    info = b1.json()
    path = settings.data_dir / "backups" / info["name"]
    assert path.is_file() and info["kind"] == "backup" and info["size_bytes"] == path.stat().st_size
    assert info["schema_version"] == head_revision()
    with closing(sqlite3.connect(path)) as con:
        assert con.execute("select count(*) from tasks").fetchone()[0] == 1
        assert con.execute("pragma integrity_check").fetchone() == ("ok",)
    b2 = client.post(f"{P}/data/backups").json()  # same frozen second
    assert b2["name"] != info["name"]
    listed = client.get(f"{P}/data/backups").json()["items"]
    assert {b["name"] for b in listed} == {info["name"], b2["name"]}
    assert not list((settings.data_dir / "backups").glob("*-wal"))
    audit = client.get(f"{P}/audit", params={"action": "workspace.backup"}).json()
    assert audit["total"] == 2


# ---- restore ----------------------------------------------------------------------------
def test_restore_round_trip_with_safety_backup(client, settings):
    seeded = seed(client)
    name = client.post(f"{P}/data/backups").json()["name"]
    client.delete(f"{P}/tasks/{seeded['task']['id']}?confirm=true")
    later = mk_task(client, title="Created after the backup")
    assert client.get(f"{P}/tasks").json()["total"] == 1

    no_confirm = client.post(f"{P}/data/restore", json={"backup_name": name})
    assert (
        no_confirm.status_code == 400
        and no_confirm.json()["error"]["code"] == "confirmation_required"
    )
    assert client.get(f"{P}/tasks/{later['id']}").status_code == 200  # untouched

    r = client.post(f"{P}/data/restore", json={"backup_name": name, "confirm": True})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["restored"] == name and out["safety_backup"].startswith("pre-restore-")
    assert (settings.data_dir / "backups" / out["safety_backup"]).is_file()
    titles = [t["title"] for t in client.get(f"{P}/tasks").json()["items"]]
    assert titles == ["Quarterly essay"]  # state of the backup
    assert client.get(f"{P}/notes", params={"q": "עולם"}).json()["items"]  # FTS survived
    assert client.get(f"{P}/documents", params={"q": "budget"}).json()["total"] == 1
    assert client.get(f"{P}/audit", params={"action": "workspace.restore"}).json()["total"] == 1
    # the app keeps working on the restored data
    assert mk_task(client, title="After restore")["title"] == "After restore"
    assert client.get(f"{P}/tasks").json()["total"] == 2
    # the safety backup holds the pre-restore state and can itself be restored
    back = client.post(
        f"{P}/data/restore", json={"backup_name": out["safety_backup"], "confirm": True}
    )
    assert back.status_code == 200
    assert [t["title"] for t in client.get(f"{P}/tasks").json()["items"]] == [
        "Created after the backup"
    ]


def test_restore_persists_across_restart(settings, clock):
    with make_client(settings, clock) as c1:
        mk_task(c1, title="Before")
        name = c1.post(f"{P}/data/backups").json()["name"]
        mk_task(c1, title="Extra")
        c1.post(f"{P}/data/restore", json={"backup_name": name, "confirm": True})
    with make_client(settings, clock) as c2:
        assert [t["title"] for t in c2.get(f"{P}/tasks").json()["items"]] == ["Before"]


def test_restore_rejects_bad_names_versions_and_corrupt_files(client, settings):
    mk_task(client)
    name = client.post(f"{P}/data/backups").json()["name"]
    d = settings.data_dir / "backups"

    def restore(n: str):
        return client.post(f"{P}/data/restore", json={"backup_name": n, "confirm": True})

    for bad in ("../time-manger.db", "..\\..\\x.db", "backup-x.db", "/etc/passwd", "a/b.db", ""):
        assert restore(bad).status_code in (404, 422), bad
    assert restore("backup-20200101T000000Z-0001_initial.db").status_code == 404

    old = d / "backup-20200101T000000Z-0001_initial.db"
    old.write_bytes((d / name).read_bytes())
    with closing(sqlite3.connect(old)) as con:
        con.execute("update alembic_version set version_num='0001_initial'")
        con.commit()
    r = restore(old.name)
    assert r.status_code == 409 and r.json()["error"]["code"] == "schema_version_mismatch"
    assert r.json()["error"]["details"]["backup_schema_version"] == "0001_initial"

    junk = d / "backup-20200102T000000Z-garbage.db"
    junk.write_bytes(b"this is not sqlite" * 100)
    assert restore(junk.name).json()["error"]["code"] == "backup_corrupt"
    assert client.get(f"{P}/tasks").json()["total"] == 1  # nothing changed by any failure
    assert not list(d.glob("pre-restore-*"))  # refused before the safety copy


# ---- delete all -------------------------------------------------------------------------
def test_delete_all_needs_the_exact_phrase(client):
    seed(client)
    for phrase in ("", "delete all my data", PHRASE + " ", "yes"):
        r = client.post(f"{P}/data/delete-all", json={"confirm_phrase": phrase})
        assert r.status_code == 400 and r.json()["error"]["code"] == "confirmation_required"
    assert client.post(f"{P}/data/delete-all", json={}).status_code == 422
    assert client.get(f"{P}/tasks").json()["total"] == 1


def test_delete_all_removes_everything_and_the_app_keeps_working(client, settings):
    seeded = seed(client)
    client.patch(f"{P}/profile", json={"display_name": "Somebody"})
    client.post(f"{P}/data/backups")
    r = client.post(
        f"{P}/data/delete-all", json={"confirm_phrase": PHRASE, "delete_backups": False}
    )
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["deleted_rows"]["tasks"] == 1 and out["deleted_rows"]["notes"] == 1
    assert out["backups_deleted"] == 0 and out["backups_kept"] == 1
    assert out["compaction"] == "complete"
    assert client.get(f"{P}/tasks/{seeded['task']['id']}").status_code == 404
    for path in ("tasks", "notes", "events", "categories", "documents", "inbox", "imports"):
        body = client.get(f"{P}/{path}")
        assert body.status_code == 200
        data = body.json()
        assert (data if isinstance(data, list) else data["items"]) == [], path
    assert client.get(f"{P}/notes", params={"q": "עולם"}).json()["items"] == []
    assert client.get(f"{P}/documents", params={"q": "budget"}).json()["total"] == 0
    assert client.get(f"{P}/profile").json()["display_name"] == ""
    audit = client.get(f"{P}/audit").json()
    assert audit["total"] == 1 and audit["items"][0]["action"] == "workspace.delete_all"
    assert len(client.get(f"{P}/data/backups").json()["items"]) == 1  # kept unless asked
    assert mk_task(client, title="Fresh start")["title"] == "Fresh start"
    raw = (settings.data_dir / "time-manger.db").read_bytes()
    assert b"Quarterly essay" not in raw and "שלום עולם".encode() not in raw


def test_delete_all_can_remove_backups_too(client, settings):
    mk_task(client)
    client.post(f"{P}/data/backups")
    r = client.post(f"{P}/data/delete-all", json={"confirm_phrase": PHRASE, "delete_backups": True})
    assert r.json()["backups_deleted"] == 1
    assert client.get(f"{P}/data/backups").json()["items"] == []


# ---- audit filters and guards -----------------------------------------------------------
def test_audit_filters(client, clock):
    t = mk_task(client, title="One")
    clock.set(clock.now() + timedelta(days=1))
    client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "completed"})
    client.post(f"{P}/notes", json={"title": "n"})
    base = datetime(2026, 6, 10, 12, 0, tzinfo=UTC)

    def count(**params) -> int:
        r = client.get(f"{P}/audit", params=params)
        assert r.status_code == 200, r.text
        return r.json()["total"]

    assert count(action="task.create") == 1 and count(action="task.transition") == 1
    assert count(action="note.create") == 1 and count(action="nope") == 0
    assert count(actor="user") == count()
    assert count(until=(base + timedelta(hours=1)).isoformat().replace("+00:00", "Z")) == 1
    assert count(since=(base + timedelta(hours=1)).isoformat().replace("+00:00", "Z")) == 2
    assert count(entity="task", action="task.transition") == 1
    assert client.get(f"{P}/audit", params={"since": "2026-06-10T00:00:00"}).status_code == 422


def test_data_endpoints_require_the_token(raw_client):
    assert raw_client.get(f"{P}/data/export").status_code == 401
    assert raw_client.post(f"{P}/data/backups").status_code == 401
    assert raw_client.post(f"{P}/data/restore", json={"backup_name": "x"}).status_code == 401
    assert (
        raw_client.post(f"{P}/data/delete-all", json={"confirm_phrase": PHRASE}).status_code == 401
    )
    assert raw_client.get(f"{P}/data/backups").status_code == 401
