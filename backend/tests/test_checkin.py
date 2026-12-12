"""Daily check-in: on day X+1 the app asks about day X's events (per occurrence) and tasks."""

from datetime import UTC, datetime

P = "/api/v1"


def at(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(UTC)


def event(client, title, start, end, **kw):
    r = client.post(
        f"{P}/events",
        json={"title": title, "start_at": start, "end_at": end, "timezone": "UTC", **kw},
    )
    assert r.status_code == 201, r.text
    return r.json()


def task(client, title, deadline, **kw):
    r = client.post(f"{P}/tasks", json={"title": title, "deadline_at": deadline, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def pending(client):
    r = client.get(f"{P}/check-in")
    assert r.status_code == 200, r.text
    return r.json()["items"]


def answer(client, *answers):
    return client.post(f"{P}/check-in/answers", json={"answers": list(answers)})


def titles(items):
    return [i["title"] for i in items]


def test_next_day_asks_about_yesterdays_event_repeat_and_task(client, clock):
    # Day X = Wed 2026-06-10, 07:00.
    clock.set(at("2026-06-10T07:00Z"))
    event(client, "Dentist", "2026-06-10T09:00:00Z", "2026-06-10T10:00:00Z")
    event(
        client,
        "Gym",
        "2026-06-03T18:00:00Z",
        "2026-06-03T19:00:00Z",
        recurrence_rule="FREQ=WEEKLY;BYDAY=WE",
    )
    task(client, "Send report", "2026-06-10T16:00:00Z")
    event(client, "Tomorrow's lecture", "2026-06-11T14:00:00Z", "2026-06-11T15:00:00Z")
    assert titles(pending(client)) == ["Gym"]  # last week's gym (June 3) is still within 7 days

    # Day X+1, 10:00.
    clock.set(at("2026-06-11T10:00Z"))
    items = pending(client)
    got = [(i["kind"], i["title"], i["start_at"][:16], i["repeats"]) for i in items]
    assert got == [
        ("event", "Dentist", "2026-06-10T09:00", False),
        ("task", "Send report", "2026-06-10T16:00", False),
        ("event", "Gym", "2026-06-10T18:00", True),
    ]
    # Not asked: the lecture has not happened yet.
    assert "Tomorrow's lecture" not in titles(items)


def test_each_week_of_a_repeating_event_is_answered_on_its_own(client, clock):
    clock.set(at("2026-06-18T12:00Z"))
    ev = event(
        client,
        "Choir",
        "2026-06-01T17:00:00Z",
        "2026-06-01T18:00:00Z",
        recurrence_rule="FREQ=DAILY",
    )
    items = [i for i in pending(client) if i["title"] == "Choir"]
    assert len(items) == 7  # one per day in the last 7 days
    first = items[0]
    r = answer(
        client,
        {
            "kind": "event",
            "id": ev["id"],
            "answer": "skipped",
            "occurrence_start": first["occurrence_start"],
        },
    )
    assert r.status_code == 200 and r.json() == {"answered": 1}
    left = [i for i in pending(client) if i["title"] == "Choir"]
    assert len(left) == 6 and first["occurrence_start"] not in [i["occurrence_start"] for i in left]
    # A repeating event is never canceled as a whole by one skipped week.
    assert client.get(f"{P}/events/{ev['id']}").json()["status"] == "scheduled"


def test_event_answers_done_and_skipped(client, clock):
    clock.set(at("2026-06-10T07:00Z"))
    a = event(client, "Meeting A", "2026-06-10T09:00:00Z", "2026-06-10T10:00:00Z")
    b = event(client, "Meeting B", "2026-06-10T11:00:00Z", "2026-06-10T12:00:00Z")
    clock.set(at("2026-06-11T08:00Z"))
    items = {i["title"]: i for i in pending(client)}
    r = answer(
        client,
        {
            "kind": "event",
            "id": a["id"],
            "answer": "done",
            "occurrence_start": items["Meeting A"]["occurrence_start"],
        },
        {
            "kind": "event",
            "id": b["id"],
            "answer": "skipped",
            "occurrence_start": items["Meeting B"]["occurrence_start"],
        },
    )
    assert r.status_code == 200
    assert pending(client) == []
    assert client.get(f"{P}/events/{a['id']}").json()["status"] == "scheduled"
    assert client.get(f"{P}/events/{b['id']}").json()["status"] == "canceled"  # greyed out


def test_task_answers_done_skipped_and_move_to_today(client, clock):
    clock.set(at("2026-06-10T07:00Z"))
    t1 = task(client, "Pay bill", "2026-06-10T15:00:00Z")
    t2 = task(client, "Call mom", "2026-06-10T15:00:00Z")
    t3 = task(client, "Write essay", "2026-06-10T15:00:00Z")
    clock.set(at("2026-06-11T09:00Z"))
    assert sorted(titles(pending(client))) == ["Call mom", "Pay bill", "Write essay"]
    r = answer(
        client,
        {"kind": "task", "id": t1["id"], "answer": "done"},
        {"kind": "task", "id": t2["id"], "answer": "skipped"},
        {"kind": "task", "id": t3["id"], "answer": "today"},
    )
    assert r.status_code == 200, r.text
    assert pending(client) == []
    assert client.get(f"{P}/tasks/{t1['id']}").json()["status"] == "completed"
    assert client.get(f"{P}/tasks/{t2['id']}").json()["status"] == "canceled"
    moved = client.get(f"{P}/tasks/{t3['id']}").json()
    assert moved["status"] == "pending"
    assert moved["deadline_at"].startswith("2026-06-11T15:00")  # same time, today


def test_not_asked_about(client, clock):
    clock.set(at("2026-06-10T07:00Z"))
    c = event(client, "Canceled class", "2026-06-10T09:00:00Z", "2026-06-10T10:00:00Z")
    client.patch(f"{P}/events/{c['id']}", json={"status": "canceled"})
    done = task(client, "Done already", "2026-06-10T15:00:00Z")
    client.post(f"{P}/tasks/{done['id']}/transition", json={"to": "completed"})
    task(client, "No deadline", None)
    task(client, "Next week", "2026-06-17T15:00:00Z")
    event(client, "Old trip", "2026-05-20T09:00:00Z", "2026-05-20T10:00:00Z")  # > 7 days ago
    clock.set(at("2026-06-11T09:00Z"))
    assert pending(client) == []


def test_answers_are_checked(client, clock):
    clock.set(at("2026-06-11T09:00Z"))
    ev = event(client, "Later today", "2026-06-11T15:00:00Z", "2026-06-11T16:00:00Z")
    bad = [
        {"kind": "event", "id": ev["id"], "answer": "done"},  # no occurrence_start
        {
            "kind": "event",
            "id": ev["id"],
            "answer": "today",
            "occurrence_start": "2026-06-11T15:00:00Z",
        },
        {"kind": "task", "id": "x", "answer": "maybe"},
    ]
    for a in bad:
        assert answer(client, a).status_code == 422
    assert answer(client).status_code == 422  # no answers
    future = {
        "kind": "event",
        "id": ev["id"],
        "answer": "done",
        "occurrence_start": "2026-06-11T15:00:00Z",
    }
    assert answer(client, future).status_code == 422  # has not happened yet
    assert answer(client, {"kind": "task", "id": "nope", "answer": "done"}).status_code == 404
