from datetime import UTC, datetime, timedelta

from conftest import make_client
from util import P, mk_event, mk_session, mk_task


def iso(dt: datetime) -> str:
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# ---- categories -------------------------------------------------------------------------
def test_category_crud_and_token_validation(client):
    r = client.post(f"{P}/categories", json={"name": "Study"})
    assert r.status_code == 201
    first = r.json()
    assert first["color_token"] == "category-1" and first["icon"] == "book"  # guessed from the name
    second = client.post(f"{P}/categories", json={"name": "Work", "icon": "briefcase"}).json()
    assert second["color_token"] == "category-2" and second["icon"] == "briefcase"
    for bad in ("#ff0000", "red", "rgb(1,2,3)", "category-9"):
        r = client.post(f"{P}/categories", json={"name": "X", "color_token": bad})
        assert r.status_code == 422, bad
    assert client.post(f"{P}/categories", json={"name": "study"}).status_code == 409
    upd = client.patch(f"{P}/categories/{first['id']}", json={"color_token": "category-5"})
    assert upd.json()["color_token"] == "category-5"
    assert client.patch(f"{P}/categories/{first['id']}", json={"name": None}).status_code == 422
    assert client.patch(f"{P}/categories/{first['id']}", json={"name": "WORK"}).status_code == 409
    assert [c["name"] for c in client.get(f"{P}/categories").json()] == ["Study", "Work"]
    assert client.delete(f"{P}/categories/{first['id']}").status_code == 400
    assert client.delete(f"{P}/categories/{first['id']}?confirm=true").status_code == 204
    assert client.get(f"{P}/categories/{first['id']}").status_code == 404


def test_assign_category_to_task_and_event_and_rename_delete(client):
    cat = client.post(f"{P}/categories", json={"name": "Study"}).json()
    t = mk_task(client, category_id=cat["id"])
    assert t["category"] == "Study" and t["category_id"] == cat["id"]
    ev = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z", category_id=cat["id"])
    assert ev["category"] == "Study" and ev["category_id"] == cat["id"]
    other = mk_task(client, title="Other")
    assert other["category_id"] is None
    assert client.get(f"{P}/tasks", params={"category_id": cat["id"]}).json()["total"] == 1

    client.patch(f"{P}/categories/{cat['id']}", json={"name": "Uni"})
    assert client.get(f"{P}/tasks/{t['id']}").json()["category"] == "Uni"
    assert client.get(f"{P}/events/{ev['id']}").json()["category"] == "Uni"

    r = client.patch(f"{P}/tasks/{other['id']}", json={"category_id": cat["id"]})
    assert r.json()["category"] == "Uni"
    r = client.patch(f"{P}/tasks/{other['id']}", json={"category_id": None})
    assert r.json()["category"] is None and r.json()["category_id"] is None

    assert client.delete(f"{P}/categories/{cat['id']}?confirm=true").status_code == 204
    after = client.get(f"{P}/tasks/{t['id']}").json()
    assert after["category"] is None and after["category_id"] is None
    assert client.get(f"{P}/events/{ev['id']}").json()["category_id"] is None


def test_legacy_category_string_links_by_name_and_unknown_id(client):
    cat = client.post(f"{P}/categories", json={"name": "Health"}).json()
    linked = mk_task(client, category="health")
    assert linked["category_id"] == cat["id"] and linked["category"] == "Health"
    plain = mk_task(client, category="Unlisted")
    assert plain["category_id"] is None and plain["category"] == "Unlisted"
    bad = client.post(f"{P}/tasks", json={"title": "x", "category_id": "nope"})
    assert bad.status_code == 404


def test_category_audit_has_no_free_text(client):
    cat = client.post(f"{P}/categories", json={"name": "SecretProject"}).json()
    rows = client.get(f"{P}/audit", params={"entity": "category"}).json()["items"]
    assert rows and "SecretProject" not in str(rows)
    assert rows[0]["after"]["name"]["chars"] == len("SecretProject")
    assert cat["id"] == rows[0]["entity_id"]


# ---- reminders --------------------------------------------------------------------------
def test_reminder_validation(client):
    t = mk_task(client)  # no deadline
    base = {"target_type": "task", "target_id": t["id"]}
    assert client.post(f"{P}/reminders", json=base).status_code == 422
    both = {**base, "offset_minutes": 5, "remind_at": "2026-06-11T10:00:00Z"}
    assert client.post(f"{P}/reminders", json=both).status_code == 422
    assert client.post(f"{P}/reminders", json={**base, "offset_minutes": 5}).status_code == 422
    assert client.post(f"{P}/reminders", json={**base, "offset_minutes": -1}).status_code == 422
    naive = {**base, "remind_at": "2026-06-11T10:00:00"}
    assert client.post(f"{P}/reminders", json=naive).status_code == 422
    missing = {"target_type": "event", "target_id": "nope", "offset_minutes": 1}
    assert client.post(f"{P}/reminders", json=missing).status_code == 404
    ok = client.post(f"{P}/reminders", json={**base, "remind_at": "2026-06-11T10:00:00Z"})
    assert ok.status_code == 201 and ok.json()["trigger_at"] == "2026-06-11T10:00:00Z"


def test_due_computation_for_all_target_types(client, clock):
    task = mk_task(client, deadline_at="2026-06-12T12:00:00Z")
    ws = mk_session(client, task["id"], "2026-06-11T09:00:00Z", "2026-06-11T10:00:00Z").json()
    ev = mk_event(client, "2026-06-11T15:00:00Z", "2026-06-11T16:00:00Z")
    made = {}
    for key, tt, tid, off in (
        ("deadline", "deadline", task["id"], 60),
        ("task", "task", task["id"], 24 * 60),
        ("session", "work_session", ws["id"], 15),
        ("event", "event", ev["id"], 30),
    ):
        r = client.post(
            f"{P}/reminders", json={"target_type": tt, "target_id": tid, "offset_minutes": off}
        )
        assert r.status_code == 201, r.text
        made[key] = r.json()
    assert made["deadline"]["trigger_at"] == "2026-06-12T11:00:00Z"
    assert made["task"]["trigger_at"] == "2026-06-11T12:00:00Z"
    assert made["session"]["trigger_at"] == "2026-06-11T08:45:00Z"
    assert made["event"]["trigger_at"] == "2026-06-11T14:30:00Z"

    def due(until: str):
        r = client.get(f"{P}/reminders/due", params={"until": until})
        assert r.status_code == 200
        return [i["id"] for i in r.json()["items"]]

    assert due("2026-06-11T08:44:59Z") == []
    assert due("2026-06-11T08:45:00Z") == [made["session"]["id"]]  # boundary is inclusive
    assert due("2026-06-11T14:30:00Z") == [made[k]["id"] for k in ("session", "task", "event")]
    got = due("2026-06-12T11:00:00Z")
    assert got == [made[k]["id"] for k in ("session", "task", "event", "deadline")]
    items = client.get(f"{P}/reminders/due", params={"until": "2026-06-12T11:00:00Z"}).json()
    assert items["items"][0]["title"] == task["title"]  # session reminder shows its task title
    # default until is "now" (fixed clock 2026-06-10 12:00): nothing due yet
    assert client.get(f"{P}/reminders/due").json()["items"] == []
    clock.set(datetime(2026, 6, 11, 12, 0, tzinfo=UTC))
    assert len(client.get(f"{P}/reminders/due").json()["items"]) == 2  # session + task


def test_absolute_reminder_dismiss_and_snooze(client, clock):
    t = mk_task(client)
    r = client.post(
        f"{P}/reminders",
        json={"target_type": "task", "target_id": t["id"], "remind_at": "2026-06-10T13:00:00Z"},
    ).json()
    until = "2026-06-10T14:00:00Z"

    def ids():
        return [
            i["id"]
            for i in client.get(f"{P}/reminders/due", params={"until": until}).json()["items"]
        ]

    assert ids() == [r["id"]]
    s = client.post(f"{P}/reminders/{r['id']}/snooze", json={"minutes": 120})
    assert s.status_code == 200 and s.json()["status"] == "snoozed"
    assert s.json()["snoozed_until"] == "2026-06-10T14:00:00Z"
    assert ids() == [r["id"]]  # due again exactly at snoozed_until
    assert (
        client.get(f"{P}/reminders/due", params={"until": "2026-06-10T13:59:59Z"}).json()["items"]
        == []
    )
    bad = client.post(f"{P}/reminders/{r['id']}/snooze", json={"minutes": 5, "until": until})
    assert bad.status_code == 422
    past = client.post(f"{P}/reminders/{r['id']}/snooze", json={"until": "2026-06-09T00:00:00Z"})
    assert past.status_code == 422
    d = client.post(f"{P}/reminders/{r['id']}/dismiss").json()
    assert d["status"] == "dismissed" and d["dismissed_at"] == "2026-06-10T12:00:00Z"
    assert ids() == []
    assert client.post(f"{P}/reminders/{r['id']}/snooze", json={"minutes": 5}).status_code == 409
    # rescheduling re-arms it
    p = client.patch(f"{P}/reminders/{r['id']}", json={"remind_at": "2026-06-10T12:30:00Z"})
    assert p.json()["status"] == "active" and p.json()["dismissed_at"] is None
    assert ids() == [r["id"]]
    assert client.get(f"{P}/reminders", params={"status": "active"}).json()["total"] == 1
    assert client.delete(f"{P}/reminders/{r['id']}").status_code == 400
    assert client.delete(f"{P}/reminders/{r['id']}?confirm=true").status_code == 204
    assert client.get(f"{P}/reminders/{r['id']}").status_code == 404


def test_reminders_do_not_fire_for_completed_or_canceled_items(client):
    done = mk_task(client, title="done", deadline_at="2026-06-20T12:00:00Z")
    gone = mk_task(client, title="gone", deadline_at="2026-06-20T12:00:00Z")
    live = mk_task(client, title="live", deadline_at="2026-06-20T12:00:00Z")
    sess_task = mk_task(client, title="s")
    ws = mk_session(client, sess_task["id"], "2026-06-15T09:00:00Z", "2026-06-15T10:00:00Z").json()
    for t in (done, gone, live):
        client.post(
            f"{P}/reminders",
            json={"target_type": "deadline", "target_id": t["id"], "offset_minutes": 10},
        )
    client.post(
        f"{P}/reminders",
        json={"target_type": "work_session", "target_id": ws["id"], "offset_minutes": 10},
    )
    until = "2026-07-01T00:00:00Z"

    def titles():
        items = client.get(f"{P}/reminders/due", params={"until": until}).json()["items"]
        return sorted(i["title"] for i in items)

    assert titles() == ["done", "gone", "live", "s"]
    client.post(f"{P}/tasks/{done['id']}/transition", json={"to": "completed"})
    client.post(f"{P}/tasks/{gone['id']}/transition", json={"to": "canceled"})
    client.post(f"{P}/work-sessions/{ws['id']}/transition", json={"to": "canceled"})
    assert titles() == ["live"]


def test_recurring_event_reminder_rolls_forward_after_dismiss(client, clock):
    ev = mk_event(
        client,
        "2026-06-11T09:00:00Z",
        "2026-06-11T10:00:00Z",
        recurrence_rule="FREQ=DAILY",
        timezone="UTC",
    )
    r = client.post(
        f"{P}/reminders", json={"target_type": "event", "target_id": ev["id"], "offset_minutes": 30}
    ).json()
    assert r["trigger_at"] == "2026-06-11T08:30:00Z"
    due = client.get(f"{P}/reminders/due", params={"until": "2026-06-11T08:30:00Z"}).json()
    assert [i["id"] for i in due["items"]] == [r["id"]]
    clock.set(datetime(2026, 6, 11, 8, 31, tzinfo=UTC))
    dismissed = client.post(f"{P}/reminders/{r['id']}/dismiss").json()
    assert dismissed["trigger_at"] == "2026-06-12T08:30:00Z"
    until = "2026-06-11T23:00:00Z"
    assert client.get(f"{P}/reminders/due", params={"until": until}).json()["items"] == []
    nxt = client.get(f"{P}/reminders/due", params={"until": "2026-06-12T08:30:00Z"}).json()
    assert [i["id"] for i in nxt["items"]] == [r["id"]]


def test_deleting_targets_removes_their_reminders(client):
    task = mk_task(client, deadline_at="2026-06-20T12:00:00Z")
    ws = mk_session(client, task["id"], "2026-06-15T09:00:00Z", "2026-06-15T10:00:00Z").json()
    ev = mk_event(client, "2026-06-16T09:00:00Z", "2026-06-16T10:00:00Z")
    for tt, tid in (("deadline", task["id"]), ("work_session", ws["id"]), ("event", ev["id"])):
        client.post(
            f"{P}/reminders", json={"target_type": tt, "target_id": tid, "offset_minutes": 5}
        )
    assert client.get(f"{P}/reminders").json()["total"] == 3
    assert client.delete(f"{P}/events/{ev['id']}?confirm=true").status_code == 204
    assert client.get(f"{P}/reminders").json()["total"] == 2
    assert client.delete(f"{P}/tasks/{task['id']}?confirm=true").status_code == 204
    assert client.get(f"{P}/reminders").json()["total"] == 0
    deleted = client.get(f"{P}/audit", params={"entity": "reminder"}).json()["items"]
    assert sum(1 for a in deleted if a["action"] == "reminder.delete") == 3


def test_reminders_and_categories_survive_restart(settings, clock):
    with make_client(settings, clock) as c1:
        cat = c1.post(f"{P}/categories", json={"name": "Keep"}).json()
        t = mk_task(c1, category_id=cat["id"], deadline_at=iso(clock.now() + timedelta(days=3)))
        r = c1.post(
            f"{P}/reminders",
            json={"target_type": "deadline", "target_id": t["id"], "offset_minutes": 60},
        ).json()
    with make_client(settings, clock) as c2:
        assert c2.get(f"{P}/reminders/{r['id']}").json()["offset_minutes"] == 60
        assert c2.get(f"{P}/categories/{cat['id']}").json()["name"] == "Keep"
        assert c2.get(f"{P}/tasks/{t['id']}").json()["category_id"] == cat["id"]
