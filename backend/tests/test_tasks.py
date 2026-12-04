from datetime import UTC, datetime

from util import P, mk_session, mk_task


def test_create_get_edit_persist(client):
    t = mk_task(client, title="Essay", priority="high", deadline_at="2026-06-20T10:00:00Z")
    assert t["status"] == "pending" and t["priority"] == "high"
    assert client.get(f"{P}/tasks/{t['id']}").json()["title"] == "Essay"
    r = client.patch(f"{P}/tasks/{t['id']}", json={"title": "Essay v2", "priority": "urgent"})
    assert r.status_code == 200 and r.json()["title"] == "Essay v2"
    hist = client.get(f"{P}/tasks/{t['id']}/history").json()
    assert [h["field"] for h in hist] == ["created", "title", "priority"]
    assert hist[1]["old_value"] == "Essay" and hist[1]["actor"] == "user"
    assert client.get(f"{P}/tasks").json()["total"] == 1


def test_patch_cannot_set_status(client):
    t = mk_task(client)
    r = client.patch(f"{P}/tasks/{t['id']}", json={"status": "completed"})
    assert r.status_code == 422


def test_delete_requires_confirm_and_is_audited(client):
    t = mk_task(client)
    r = client.delete(f"{P}/tasks/{t['id']}")
    assert r.status_code == 400 and r.json()["error"]["code"] == "confirmation_required"
    assert client.delete(f"{P}/tasks/{t['id']}?confirm=true").status_code == 204
    assert client.get(f"{P}/tasks/{t['id']}").status_code == 404
    audit = client.get(f"{P}/audit", params={"entity": "task", "entity_id": t["id"]}).json()
    assert {a["action"] for a in audit["items"]} == {"task.create", "task.delete"}


def test_subtasks_delete_parent_is_explicit(client):
    parent = mk_task(client, title="Project")
    r = client.post(f"{P}/tasks/{parent['id']}/subtasks", json={"title": "Part 1"})
    assert r.status_code == 201 and r.json()["parent_task_id"] == parent["id"]
    assert client.get(f"{P}/tasks/{parent['id']}/subtasks").json()["total"] == 1
    # one level only
    sub = r.json()
    assert client.post(f"{P}/tasks/{sub['id']}/subtasks", json={"title": "x"}).status_code == 422
    # needs an explicit choice
    r = client.delete(f"{P}/tasks/{parent['id']}?confirm=true")
    assert r.status_code == 409 and r.json()["error"]["code"] == "task_has_subtasks"
    assert r.json()["error"]["details"]["subtask_count"] == 1
    r = client.delete(f"{P}/tasks/{parent['id']}?confirm=true&subtasks=detach")
    assert r.status_code == 204
    kept = client.get(f"{P}/tasks/{sub['id']}").json()
    assert kept["parent_task_id"] is None


def test_subtasks_cascade_delete(client):
    parent = mk_task(client)
    sub = client.post(f"{P}/tasks/{parent['id']}/subtasks", json={"title": "c"}).json()
    r = client.delete(f"{P}/tasks/{parent['id']}?confirm=true&subtasks=delete")
    assert r.status_code == 204
    assert client.get(f"{P}/tasks/{sub['id']}").status_code == 404


def test_complete_cancel_reopen_restore(client):
    t = mk_task(client, deadline_at="2026-06-30T10:00:00Z")
    tid = t["id"]
    r = client.post(f"{P}/tasks/{tid}/transition", json={"to": "in_progress"})
    assert r.json()["task"]["status"] == "in_progress"
    r = client.post(f"{P}/tasks/{tid}/transition", json={"to": "completed"})
    task = r.json()["task"]
    assert task["status"] == "completed" and task["completed_at"] == "2026-06-10T12:00:00Z"
    assert client.post(f"{P}/tasks/{tid}/transition", json={"to": "pending"}).status_code == 200
    r = client.post(f"{P}/tasks/{tid}/transition", json={"to": "canceled"})
    assert r.json()["task"]["canceled_at"] == "2026-06-10T12:00:00Z"
    r = client.post(f"{P}/tasks/{tid}/transition", json={"to": "pending"})
    assert r.json()["task"]["status"] == "pending" and r.json()["task"]["canceled_at"] is None


def test_invalid_transitions_return_409(client):
    t = mk_task(client, deadline_at="2026-06-30T10:00:00Z")
    tid = t["id"]
    r = client.post(f"{P}/tasks/{tid}/transition", json={"to": "missed"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "invalid_transition"
    client.post(f"{P}/tasks/{tid}/transition", json={"to": "completed"})
    r = client.post(f"{P}/tasks/{tid}/transition", json={"to": "in_progress"})
    assert r.status_code == 409
    assert r.json()["error"]["details"]["allowed"] == ["pending"]
    r = client.post(f"{P}/tasks/{tid}/transition", json={"to": "bogus"})
    assert r.status_code == 422


def test_missed_is_derived_from_deadline(client, clock):
    t = mk_task(client, deadline_at="2026-06-09T10:00:00Z")
    got = client.get(f"{P}/tasks/{t['id']}").json()
    assert got["status"] == "missed"
    hist = client.get(f"{P}/tasks/{t['id']}/history").json()
    assert hist[-1]["field"] == "status" and hist[-1]["actor"] == "system"
    assert client.get(f"{P}/tasks?status=missed").json()["total"] == 1
    # cannot go back to pending until the deadline moves to the future
    r = client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "pending"})
    assert (
        r.status_code == 409 and r.json()["error"]["details"]["reason"] == "deadline_not_in_future"
    )
    client.patch(f"{P}/tasks/{t['id']}", json={"deadline_at": "2026-06-25T10:00:00Z"})
    r = client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "pending"})
    assert r.status_code == 200 and r.json()["task"]["status"] == "pending"
    # completed tasks never become missed
    done = mk_task(client, deadline_at="2026-06-11T10:00:00Z")
    client.post(f"{P}/tasks/{done['id']}/transition", json={"to": "completed"})
    clock.set(datetime(2026, 7, 1, tzinfo=UTC))
    assert client.get(f"{P}/tasks/{done['id']}").json()["status"] == "completed"


def test_missed_session_does_not_mark_task_missed(client):
    t = mk_task(client, kind="assignment", deadline_at="2026-06-20T10:00:00Z")
    r = mk_session(client, t["id"], "2026-06-10T08:00:00Z", "2026-06-10T09:00:00Z")
    assert r.status_code == 201
    sessions = client.get(f"{P}/work-sessions").json()
    assert sessions[0]["status"] == "missed"
    assert client.get(f"{P}/tasks/{t['id']}").json()["status"] == "pending"
    hist = client.get(f"{P}/tasks/{t['id']}/history").json()
    assert all(h["field"] != "status" for h in hist)
    audit = client.get(f"{P}/audit", params={"entity": "work_session"}).json()["items"]
    assert any(a["actor"] == "system" for a in audit)


def test_session_start_moves_task_in_progress_and_rules(client):
    t = mk_task(client, deadline_at="2026-06-20T10:00:00Z")
    s = mk_session(client, t["id"], "2026-06-11T08:00:00Z", "2026-06-11T09:00:00Z").json()
    r = client.post(f"{P}/work-sessions/{s['id']}/transition", json={"to": "in_progress"})
    assert r.status_code == 200
    assert client.get(f"{P}/tasks/{t['id']}").json()["status"] == "in_progress"
    r = client.post(f"{P}/work-sessions/{s['id']}/transition", json={"to": "missed"})
    assert r.status_code == 409
    assert client.delete(f"{P}/work-sessions/{s['id']}").status_code == 400
    assert client.delete(f"{P}/work-sessions/{s['id']}?confirm=true").status_code == 204
    # no scheduling on completed tasks
    client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "completed"})
    r = mk_session(client, t["id"], "2026-06-12T08:00:00Z", "2026-06-12T09:00:00Z")
    assert r.status_code == 409 and r.json()["error"]["code"] == "task_not_schedulable"


def test_recurring_task_creates_next_occurrence(client):
    t = mk_task(
        client, title="Daily review", deadline_at="2026-06-10T06:00:00Z",
        recurrence_rule="FREQ=DAILY", timezone="Asia/Jerusalem",
    )  # fmt: skip
    r = client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "completed"})
    assert r.status_code == 200, r.text  # completing a (derived-missed) task late is allowed
    nxt = r.json()["next_task"]
    assert nxt["deadline_at"] == "2026-06-11T06:00:00Z" and nxt["status"] == "pending"
    assert nxt["recurrence_parent_id"] == t["id"] and nxt["recurrence_rule"] == "FREQ=DAILY"
    # reopen + complete again must not duplicate the next occurrence
    client.patch(f"{P}/tasks/{t['id']}", json={"deadline_at": "2026-06-10T06:00:00Z"})
    client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "pending"})
    r = client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "completed"})
    assert r.json()["next_task"] is None
    assert client.get(f"{P}/tasks").json()["total"] == 2


def test_recurring_task_next_occurrence_across_dst(client, clock):
    # Fri 2026-03-20 09:00 IST (UTC+2) weekly; DST starts Fri 2026-03-27 at 02:00 -> IDT (UTC+3)
    clock.set(datetime(2026, 3, 20, 12, 0, tzinfo=UTC))
    t = mk_task(
        client, deadline_at="2026-03-20T07:00:00Z", recurrence_rule="FREQ=WEEKLY",
        timezone="Asia/Jerusalem",
    )  # fmt: skip
    r = client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "completed"})
    assert r.json()["next_task"]["deadline_at"] == "2026-03-27T06:00:00Z"


def test_recurrence_validation(client):
    bad = {"title": "x", "deadline_at": "2026-06-20T10:00:00Z"}
    for rule in ("FREQ=NOPE", "garbage", "FREQ=HOURLY", "FREQ=DAILY;COUNT=3", "DTSTART:2026"):
        r = client.post(f"{P}/tasks", json={**bad, "recurrence_rule": rule})
        assert r.status_code == 422, rule
    r = client.post(f"{P}/tasks", json={"title": "x", "recurrence_rule": "FREQ=DAILY"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"


def test_validation_limits(client):
    assert client.post(f"{P}/tasks", json={"title": ""}).status_code == 422
    assert client.post(f"{P}/tasks", json={"title": "x" * 201}).status_code == 422
    assert client.post(f"{P}/tasks", json={"title": "x", "priority": "p0"}).status_code == 422
    assert client.post(f"{P}/tasks", json={"title": "x", "extra": 1}).status_code == 422
    r = client.post(f"{P}/tasks", json={"title": "x", "deadline_at": "2026-06-20T10:00:00"})
    assert r.status_code == 422
    # offsets are accepted and normalized to UTC
    r = client.post(f"{P}/tasks", json={"title": "x", "deadline_at": "2026-06-20T10:00:00+03:00"})
    assert r.json()["deadline_at"] == "2026-06-20T07:00:00Z"
