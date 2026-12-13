"""Whole-feature QA for categories with many (50+) categories: names, colors, assigning,
filters, analytics, export/backup, links and deleting (single and many)."""

import io
import json
import time
import unicodedata
import zipfile

from util import P, mk_event, mk_session, mk_task

COLORS = [f"category-{i}" for i in range(1, 9)]


def cat(client, name: str, **kw) -> dict:
    r = client.post(f"{P}/categories", json={"name": name, **kw})
    assert r.status_code == 201, (name, r.text)
    return r.json()


def test_fifty_categories_names_and_colors(client):
    made = [cat(client, f"Cat {i:02d}") for i in range(40)]
    # the automatic color goes round all 8 colors in order
    assert [c["color_token"] for c in made[:16]] == COLORS * 2
    odd = {
        "long": "L" * 64,
        "he": "לימודים",
        "ar": "دراسة",
        "emoji": "🏃 Sport",
        "flag": "🏳️‍🌈",
        "mixed": "Work עבודה عمل",
        "spaces": "  Padded  ",
        "dots": "a.b:c",
        "html": "<b>bold</b>",
    }
    for i, (key, name) in enumerate(odd.items()):
        c = cat(client, name, color_token=COLORS[i % 8])
        assert c["name"] == name.strip(), key
        assert c["color_token"] == COLORS[i % 8]
    cat(client, "Last one")
    assert len(client.get(f"{P}/categories").json()) == 50

    # refused: empty, blank, too long, duplicates (any case, extra spaces), bad colors
    for bad in ("", "   ", "L" * 65):
        assert client.post(f"{P}/categories", json={"name": bad}).status_code == 422, bad
    for dup in ("cat 01", "CAT 01", " Cat 01 ", "לימודים", "padded", "🏃 sport"):
        r = client.post(f"{P}/categories", json={"name": dup})
        assert r.status_code == 409 and r.json()["error"]["code"] == "category_exists", dup
    for bad in ("category-0", "category-9", "#123456", "red"):
        r = client.post(f"{P}/categories", json={"name": "New", "color_token": bad})
        assert r.status_code == 422, bad

    # the list keeps the order they were made in (the user can reorder), and is quick
    t0 = time.perf_counter()
    names = [c["name"] for c in client.get(f"{P}/categories").json()]
    assert time.perf_counter() - t0 < 1.0
    assert names[:3] == ["Cat 00", "Cat 01", "Cat 02"] and names[-1] == "Last one"


def test_duplicates_ignore_case_in_any_script_and_unicode_form(client):
    cat(client, "Ärger")
    assert client.post(f"{P}/categories", json={"name": "ärger"}).status_code == 409
    cat(client, unicodedata.normalize("NFC", "Café"))
    nfd = unicodedata.normalize("NFD", "Café")
    assert client.post(f"{P}/categories", json={"name": nfd}).status_code == 409
    # a name is stored in one form, so the same-looking name always matches
    made = cat(client, unicodedata.normalize("NFD", "Crème"))
    assert made["name"] == unicodedata.normalize("NFC", "Crème")
    task = mk_task(client, category="crème")
    assert task["category_id"] == made["id"]


def test_automatic_color_prefers_an_unused_color(client):
    made = [cat(client, f"C{i}") for i in range(8)]
    assert [c["color_token"] for c in made] == COLORS
    client.delete(f"{P}/categories/{made[2]['id']}?confirm=true")  # category-3 is free again
    assert cat(client, "Next")["color_token"] == "category-3"
    # all colors used once: the least used, first in order
    assert cat(client, "Ninth")["color_token"] == "category-1"


def test_rename_recolor_and_assign_many(client):
    cats = [cat(client, f"Area {i}") for i in range(50)]
    tasks = [mk_task(client, title=f"T{i}", category_id=cats[i % 5]["id"]) for i in range(15)]
    evs = [
        mk_event(
            client, f"2026-06-1{i}T08:00:00Z", f"2026-06-1{i}T09:00:00Z",
            title=f"E{i}", category_id=cats[i]["id"],
        )
        for i in range(5)
    ]  # fmt: skip
    for c in cats[:5]:
        assert client.get(f"{P}/tasks", params={"category_id": c["id"]}).json()["total"] == 3

    # rename (also to a different case of itself) and recolor
    r = client.patch(f"{P}/categories/{cats[0]['id']}", json={"name": "AREA 0"})
    assert r.status_code == 200 and r.json()["name"] == "AREA 0"
    r = client.patch(
        f"{P}/categories/{cats[0]['id']}", json={"name": "עבודה", "color_token": "category-8"}
    )
    assert r.json()["color_token"] == "category-8"
    assert client.get(f"{P}/tasks/{tasks[0]['id']}").json()["category"] == "עבודה"
    assert client.get(f"{P}/events/{evs[0]['id']}").json()["category"] == "עבודה"
    assert (
        client.patch(f"{P}/categories/{cats[1]['id']}", json={"name": "עבודה"}).status_code == 409
    )

    # the calendar feed carries the category of events and tasks
    feed = client.get(
        f"{P}/calendar", params={"start": "2026-06-08T00:00:00Z", "end": "2026-06-22T00:00:00Z"}
    ).json()
    items = feed["items"] if isinstance(feed, dict) else feed
    by_title = {i["title"]: i for i in items}
    assert by_title["E0"]["category_id"] == cats[0]["id"]

    # move a task to another category, then to none
    r = client.patch(f"{P}/tasks/{tasks[0]['id']}", json={"category_id": cats[49]["id"]})
    assert r.json()["category"] == "Area 49"
    r = client.patch(f"{P}/tasks/{tasks[0]['id']}", json={"category_id": None})
    assert r.json()["category_id"] is None and r.json()["category"] is None
    # an unknown category is refused, not silently dropped
    r = client.patch(f"{P}/tasks/{tasks[1]['id']}", json={"category_id": "nope"})
    assert r.status_code == 404


def test_analytics_per_category_after_rename_and_delete(client):
    a, b = cat(client, "Alpha"), cat(client, "Beta")
    t1 = mk_task(client, title="A1", category_id=a["id"])
    t2 = mk_task(client, title="B1", category_id=b["id"])
    for t, start, end in ((t1, "08:00", "09:00"), (t2, "10:00", "10:59")):
        r = mk_session(client, t["id"], f"2026-06-10T{start}:00Z", f"2026-06-10T{end}:00Z")
        assert r.status_code == 201, r.text
        done = client.post(
            f"{P}/work-sessions/{r.json()['id']}/transition", json={"to": "completed"}
        )
        assert done.status_code == 200, done.text
        done = client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "completed"})
        assert done.status_code == 200, done.text

    def per_cat() -> dict:
        s = client.get(f"{P}/analytics/summary", params={"range": "week", "date": "2026-06-10"})
        assert s.status_code == 200, s.text
        return {c["category"]: (c["minutes"], c["tasks_completed"]) for c in s.json()["categories"]}

    assert per_cat() == {"Alpha": (60, 1), "Beta": (59, 1)}
    client.patch(f"{P}/categories/{a['id']}", json={"name": "Alef"})
    assert per_cat() == {"Alef": (60, 1), "Beta": (59, 1)}
    client.delete(f"{P}/categories/{b['id']}?confirm=true")
    assert per_cat() == {"Alef": (60, 1), None: (59, 1)}


def test_delete_single_and_many_keeps_items(client):
    cats = [cat(client, f"D{i}") for i in range(50)]
    tasks = [mk_task(client, title=f"T{i}", category_id=cats[i]["id"]) for i in range(50)]
    ev = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z", category_id=cats[0]["id"])
    linked = mk_task(client, title="Linked", event_id=ev["id"], category_id=cats[0]["id"])
    session = mk_session(client, tasks[1]["id"], "2026-06-11T08:00:00Z", "2026-06-11T09:00:00Z")
    assert session.status_code == 201

    assert client.delete(f"{P}/categories/{cats[0]['id']}").status_code == 400  # needs confirm
    assert client.delete(f"{P}/categories/{cats[0]['id']}?confirm=true").status_code == 204
    for cid in [c["id"] for c in cats[1:]]:
        assert client.delete(f"{P}/categories/{cid}?confirm=true").status_code == 204
    assert client.get(f"{P}/categories").json() == []
    assert client.delete(f"{P}/categories/{cats[0]['id']}?confirm=true").status_code == 404

    all_tasks = client.get(f"{P}/tasks", params={"limit": 200}).json()
    assert all_tasks["total"] == 51
    assert all(t["category_id"] is None and t["category"] is None for t in all_tasks["items"])
    e = client.get(f"{P}/events/{ev['id']}").json()
    assert e["category_id"] is None and e["category"] is None
    assert client.get(f"{P}/tasks/{linked['id']}").json()["event_id"] == ev["id"]  # link kept
    assert len(client.get(f"{P}/work-sessions").json()) == 1


def test_export_and_backup_keep_categories(client):
    c = cat(client, "Export me", color_token="category-6")
    mk_task(client, title="With cat", category_id=c["id"])
    z = zipfile.ZipFile(io.BytesIO(client.get(f"{P}/data/export").content))
    blob = {n: z.read(n) for n in z.namelist()}
    cat_file = next(n for n in blob if "categor" in n)
    rows = json.loads(blob[cat_file])
    rows = rows["rows"] if isinstance(rows, dict) else rows
    assert any(r["name"] == "Export me" and r["color_token"] == "category-6" for r in rows)

    name = client.post(f"{P}/data/backups").json()["name"]
    client.delete(f"{P}/categories/{c['id']}?confirm=true")
    r = client.post(f"{P}/data/restore", json={"backup_name": name, "confirm": True})
    assert r.status_code == 200, r.text
    back = client.get(f"{P}/categories").json()
    assert [(x["name"], x["color_token"]) for x in back] == [("Export me", "category-6")]
    t = client.get(f"{P}/tasks").json()["items"][0]
    assert t["category_id"] == c["id"]


def test_asta_suggestion_with_a_category_name(client):
    work = cat(client, "Work")
    r = client.post(f"{P}/imports/text", json={"text": "Send the report by 2026-06-15\n"})
    assert r.status_code in (200, 201), r.text
    item = client.get(f"{P}/inbox").json()["items"][0]
    client.patch(f"{P}/inbox/{item['id']}", json={"payload": {"category": "work"}})
    made = client.post(f"{P}/inbox/{item['id']}/approve").json()
    t = client.get(f"{P}/tasks/{made['created_id']}").json()
    assert t["category_id"] == work["id"] and t["category"] == "Work"
