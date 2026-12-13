"""Tasks linked to a calendar event: the event's "Get ready" checklist."""

from datetime import UTC, datetime

from util import mk_session

P = "/api/v1"


def event(client, title, start, end, **kw):
    r = client.post(
        f"{P}/events",
        json={"title": title, "start_at": start, "end_at": end, "timezone": "UTC", **kw},
    )
    assert r.status_code == 201, r.text
    return r.json()


def task(client, title, **kw):
    r = client.post(f"{P}/tasks", json={"title": title, **kw})
    assert r.status_code == 201, r.text
    return r.json()


def feed(client, start, end):
    r = client.get(f"{P}/calendar", params={"start": start, "end": end})
    assert r.status_code == 200, r.text
    return r.json()["items"]


def ev_item(items, event_id, start=None):
    return next(
        i for i in items
        if i["kind"] == "event" and i["id"] == event_id
        and (start is None or i["start_at"] == start)
    )  # fmt: skip


def test_link_shows_on_task_and_in_calendar_feed(client):
    ev = event(client, "Team meeting", "2026-06-11T10:00:00Z", "2026-06-11T11:00:00Z")
    t = task(client, "Prepare slides", event_id=ev["id"], deadline_at="2026-06-11T09:00:00Z")
    assert t["event_id"] == ev["id"] and t["event_occurrence_start"] is None
    assert t["event"]["title"] == "Team meeting"
    assert t["event"]["start_at"] == "2026-06-11T10:00:00Z"
    other = task(client, "Book the room", event_id=ev["id"])
    task(client, "Unrelated")

    listed = client.get(f"{P}/tasks", params={"event_id": ev["id"]}).json()
    assert {i["title"] for i in listed["items"]} == {"Prepare slides", "Book the room"}

    items = feed(client, "2026-06-11T00:00:00Z", "2026-06-12T00:00:00Z")
    assert (ev_item(items, ev["id"])["linked_total"], ev_item(items, ev["id"])["linked_done"]) == (
        2,
        0,
    )
    # linked tasks are not drawn as their own deadline markers: the event stands for them
    assert not [i for i in items if i["kind"] == "deadline"]

    client.post(f"{P}/tasks/{other['id']}/transition", json={"to": "completed"})
    items = feed(client, "2026-06-11T00:00:00Z", "2026-06-12T00:00:00Z")
    assert ev_item(items, ev["id"])["linked_done"] == 1
    client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "canceled"})
    items = feed(client, "2026-06-11T00:00:00Z", "2026-06-12T00:00:00Z")
    assert (ev_item(items, ev["id"])["linked_total"], ev_item(items, ev["id"])["linked_done"]) == (
        1,
        1,
    )

    occ = client.get(
        f"{P}/events/occurrences",
        params={"start": "2026-06-11T00:00:00Z", "end": "2026-06-12T00:00:00Z"},
    ).json()
    assert occ[0]["linked_total"] == 1


def test_bad_links_are_refused_and_unlink_works(client):
    r = client.post(f"{P}/tasks", json={"title": "x", "event_id": "nope"})
    assert r.status_code == 404
    ev = event(client, "Dentist", "2026-06-12T16:00:00Z", "2026-06-12T17:00:00Z")
    t = task(client, "Fill in the forms")
    r = client.patch(f"{P}/tasks/{t['id']}", json={"event_id": ev["id"]})
    assert r.status_code == 200 and r.json()["event"]["title"] == "Dentist"
    r = client.patch(f"{P}/tasks/{t['id']}", json={"event_id": None})
    assert r.json()["event_id"] is None and r.json()["event"] is None
    hist = client.get(f"{P}/tasks/{t['id']}/history").json()
    assert [h["field"] for h in hist].count("event_id") == 2


def test_repeating_event_links_one_occurrence(client):
    ev = event(
        client, "Weekly stand-up", "2026-06-08T09:00:00Z", "2026-06-08T09:30:00Z",
        recurrence_rule="FREQ=WEEKLY",
    )  # fmt: skip
    r = client.post(f"{P}/tasks", json={"title": "Agenda", "event_id": ev["id"]})
    assert r.status_code == 422  # which week?
    r = client.post(
        f"{P}/tasks",
        json={
            "title": "Agenda",
            "event_id": ev["id"],
            "event_occurrence_start": "2026-06-16T09:00:00Z",
        },
    )
    assert r.status_code == 422  # not an occurrence
    t = task(client, "Agenda", event_id=ev["id"], event_occurrence_start="2026-06-15T09:00:00Z")
    assert t["event"]["start_at"] == "2026-06-15T09:00:00Z"
    assert t["event"]["end_at"] == "2026-06-15T09:30:00Z" and t["event"]["is_recurring"]

    items = feed(client, "2026-06-08T00:00:00Z", "2026-06-23T00:00:00Z")
    counts = {
        i["start_at"]: i["linked_total"]
        for i in items
        if i["kind"] == "event" and i["id"] == ev["id"]
    }
    assert counts == {
        "2026-06-08T09:00:00Z": 0, "2026-06-15T09:00:00Z": 1, "2026-06-22T09:00:00Z": 0,
    }  # fmt: skip

    # moving the whole series keeps the task on "its" week
    r = client.patch(
        f"{P}/events/{ev['id']}",
        json={"start_at": "2026-06-08T10:00:00Z", "end_at": "2026-06-08T10:30:00Z"},
    )
    assert r.status_code == 200, r.text
    moved = client.get(f"{P}/tasks/{t['id']}").json()
    assert moved["event_occurrence_start"] == "2026-06-15T10:00:00Z"


def test_event_moves_with_move_keep_or_unlink(client):
    ev = event(client, "Client demo", "2026-06-11T14:00:00Z", "2026-06-11T15:00:00Z")
    a = task(client, "Slides", event_id=ev["id"], deadline_at="2026-06-11T13:00:00Z")

    def move(start, end, choice):
        r = client.patch(
            f"{P}/events/{ev['id']}",
            json={"start_at": start, "end_at": end, "linked_tasks": choice},
        )
        assert r.status_code == 200, r.text
        return client.get(f"{P}/tasks/{a['id']}").json()

    after = move("2026-06-12T14:00:00Z", "2026-06-12T15:00:00Z", "move")
    assert after["deadline_at"] == "2026-06-12T13:00:00Z" and after["event_id"] == ev["id"]
    after = move("2026-06-13T14:00:00Z", "2026-06-13T15:00:00Z", "keep")
    assert after["deadline_at"] == "2026-06-12T13:00:00Z" and after["event_id"] == ev["id"]
    after = move("2026-06-14T14:00:00Z", "2026-06-14T15:00:00Z", "unlink")
    assert after["event_id"] is None and after["deadline_at"] == "2026-06-12T13:00:00Z"


def test_missed_task_returns_to_pending_when_moved_ahead(client, clock):
    ev = event(client, "Review", "2026-06-10T13:00:00Z", "2026-06-10T14:00:00Z")
    t = task(client, "Read notes", event_id=ev["id"], deadline_at="2026-06-10T11:00:00Z")
    assert client.get(f"{P}/tasks/{t['id']}").json()["status"] == "missed"
    client.patch(
        f"{P}/events/{ev['id']}",
        json={"start_at": "2026-06-12T13:00:00Z", "end_at": "2026-06-12T14:00:00Z",
              "linked_tasks": "move"},
    )  # fmt: skip
    after = client.get(f"{P}/tasks/{t['id']}").json()
    assert after["status"] == "pending" and after["deadline_at"] == "2026-06-12T11:00:00Z"


def test_cancel_and_delete_event(client):
    ev = event(client, "Trip", "2026-06-20T08:00:00Z", "2026-06-20T18:00:00Z")
    a = task(client, "Pack", event_id=ev["id"])
    done = task(client, "Book bus", event_id=ev["id"])
    client.post(f"{P}/tasks/{done['id']}/transition", json={"to": "completed"})
    r = client.patch(
        f"{P}/events/{ev['id']}", json={"status": "canceled", "linked_tasks": "cancel"}
    )
    assert r.status_code == 200
    assert client.get(f"{P}/tasks/{a['id']}").json()["status"] == "canceled"
    assert client.get(f"{P}/tasks/{done['id']}").json()["status"] == "completed"

    ev2 = event(client, "Party", "2026-06-21T18:00:00Z", "2026-06-21T22:00:00Z")
    b = task(client, "Buy a gift", event_id=ev2["id"])
    c = task(client, "Bake a cake")
    r = client.delete(
        f"{P}/events/{ev2['id']}", params={"confirm": "true", "linked_tasks": "cancel"}
    )
    assert r.status_code == 204
    gift = client.get(f"{P}/tasks/{b['id']}").json()
    assert gift["status"] == "canceled" and gift["event_id"] is None
    ev3 = event(client, "Lunch", "2026-06-22T12:00:00Z", "2026-06-22T13:00:00Z")
    client.patch(f"{P}/tasks/{c['id']}", json={"event_id": ev3["id"]})
    assert client.delete(f"{P}/events/{ev3['id']}", params={"confirm": "true"}).status_code == 204
    cake = client.get(f"{P}/tasks/{c['id']}").json()
    assert cake["status"] == "pending" and cake["event_id"] is None  # kept, unlinked


def test_reminder_before_the_event_only_if_not_done(client):
    ev = event(client, "Exam", "2026-06-12T09:00:00Z", "2026-06-12T11:00:00Z")
    t = task(client, "Revise", event_id=ev["id"], event_reminder_minutes=1440)
    assert t["event_reminder_minutes"] == 1440

    def due(until):
        r = client.get(f"{P}/reminders/due", params={"until": until})
        assert r.status_code == 200, r.text
        return [i for i in r.json()["items"] if i["target_type"] == "linked_event"]

    assert due("2026-06-11T08:59:00Z") == []
    hits = due("2026-06-11T09:00:00Z")
    assert len(hits) == 1 and hits[0]["target_id"] == t["id"]

    # changing it, then unlinking, removes it
    r = client.patch(f"{P}/tasks/{t['id']}", json={"event_reminder_minutes": 60})
    assert r.json()["event_reminder_minutes"] == 60
    assert due("2026-06-11T09:00:00Z") == []
    client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "completed"})
    assert due("2026-06-12T08:30:00Z") == []
    client.post(f"{P}/tasks/{t['id']}/transition", json={"to": "pending"})
    r = client.patch(f"{P}/tasks/{t['id']}", json={"event_id": None})
    assert r.json()["event_reminder_minutes"] is None
    assert client.get(f"{P}/reminders", params={"target_id": t["id"]}).json()["total"] == 0


def test_link_settings(client):
    p = client.get(f"{P}/preferences").json()
    assert (p["link_deadline_before_event"], p["link_deadline_anchor"]) == (True, "end")
    assert p["link_deadline_minutes"] == 0
    assert (p["link_remind"], p["link_remind_minutes"], p["link_take_category"]) == (
        True,
        1440,
        True,
    )
    r = client.patch(
        f"{P}/preferences",
        json={"link_deadline_anchor": "start", "link_deadline_minutes": 30, "link_remind": False},
    )
    assert r.status_code == 200
    out = r.json()
    assert (out["link_deadline_anchor"], out["link_deadline_minutes"], out["link_remind"]) == (
        "start",
        30,
        False,
    )
    assert client.patch(f"{P}/preferences", json={"link_deadline_anchor": "mid"}).status_code == 422
    assert client.patch(f"{P}/preferences", json={"link_remind": None}).status_code == 422


def test_asta_suggestion_carries_a_guessed_link(client):
    cat = client.post(f"{P}/categories", json={"name": "Work", "color_token": "category-2"})
    assert cat.status_code == 201, cat.text
    ev = event(
        client, "Team meeting", "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z",
        category_id=cat.json()["id"],
    )  # fmt: skip
    r = client.post(
        f"{P}/imports/text",
        json={
            "text": "Prepare slides for the team meeting by 2026-06-15\nBuy milk by 2026-06-16\n"
        },
    )
    assert r.status_code in (200, 201), r.text
    items = {i["title"]: i for i in client.get(f"{P}/inbox").json()["items"]}
    slides = items["Prepare slides for the team meeting by 2026-06-15"]
    assert slides["proposed_payload"]["event_id"] == ev["id"]
    assert slides["evidence"]["event_link"] == "guessed"
    assert "event_id" not in items["Buy milk by 2026-06-16"]["proposed_payload"]

    r = client.post(f"{P}/inbox/{slides['id']}/approve")
    assert r.status_code == 200, r.text
    made = client.get(f"{P}/tasks/{r.json()['created_id']}").json()
    assert made["event_id"] == ev["id"]
    assert made["category_id"] == cat.json()["id"]  # taken from the event
    assert made["event_reminder_minutes"] == 1440

    # the user can unlink a suggestion before approving it
    milk = items["Buy milk by 2026-06-16"]
    client.patch(f"{P}/inbox/{milk['id']}", json={"payload": {"event_id": ev["id"]}})
    client.patch(f"{P}/inbox/{milk['id']}", json={"payload": {"event_id": None}})
    r = client.post(f"{P}/inbox/{milk['id']}/approve")
    assert client.get(f"{P}/tasks/{r.json()['created_id']}").json()["event_id"] is None


def test_deadline_default_comes_from_settings_on_approval(client):
    ev = event(client, "Board review", "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z")
    r = client.post(f"{P}/imports/text", json={"text": "Notes\nPrint the board review pack\n"})
    assert r.status_code in (200, 201)
    items = client.get(f"{P}/inbox").json()["items"]
    item = items[0]
    r = client.patch(
        f"{P}/inbox/{item['id']}",
        json={
            "classification": "task",
            "payload": {"title": "Print the pack", "event_id": ev["id"]},
        },
    )
    assert r.status_code == 200, r.text
    r = client.post(f"{P}/inbox/{item['id']}/approve")
    assert r.status_code == 200, r.text
    made = client.get(f"{P}/tasks/{r.json()['created_id']}").json()
    assert made["deadline_at"] == "2026-06-15T11:00:00Z"  # due when the event ends (default)


def _unused() -> datetime:  # keep the import for readers who copy helpers
    return datetime.now(UTC)


def test_event_that_starts_or_stops_repeating_keeps_its_tasks_valid(client):
    ev = event(client, "Yoga", "2026-06-11T17:00:00Z", "2026-06-11T18:00:00Z")
    t = task(client, "Bring a mat", event_id=ev["id"])
    r = client.patch(f"{P}/events/{ev['id']}", json={"recurrence_rule": "FREQ=WEEKLY"})
    assert r.status_code == 200, r.text
    now_weekly = client.get(f"{P}/tasks/{t['id']}").json()
    assert now_weekly["event_occurrence_start"] == "2026-06-11T17:00:00Z"
    # saving the task again with its link (as the web app does) still works
    r = client.patch(
        f"{P}/tasks/{t['id']}",
        json={"title": "Bring a yoga mat", "event_id": ev["id"],
              "event_occurrence_start": now_weekly["event_occurrence_start"]},
    )  # fmt: skip
    assert r.status_code == 200, r.text
    r = client.patch(f"{P}/events/{ev['id']}", json={"recurrence_rule": None})
    assert r.status_code == 200, r.text
    assert client.get(f"{P}/tasks/{t['id']}").json()["event_occurrence_start"] is None


def test_deadline_before_the_start_when_chosen(client):
    client.patch(
        f"{P}/preferences", json={"link_deadline_anchor": "start", "link_deadline_minutes": 60}
    )
    ev = event(client, "Board review", "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z")
    client.post(f"{P}/imports/text", json={"text": "Notes\nPrint the board review pack\n"})
    item = client.get(f"{P}/inbox").json()["items"][0]
    client.patch(
        f"{P}/inbox/{item['id']}",
        json={"classification": "task", "payload": {"title": "Print", "event_id": ev["id"]}},
    )
    made = client.post(f"{P}/inbox/{item['id']}/approve").json()
    assert client.get(f"{P}/tasks/{made['created_id']}").json()["deadline_at"] == (
        "2026-06-15T09:00:00Z"
    )


def test_calendar_hides_linked_tasks_but_keeps_sessions_at_other_times(client):
    ev = event(client, "Workshop", "2026-06-11T10:00:00Z", "2026-06-11T12:00:00Z")
    t = task(client, "Bring the laptop", event_id=ev["id"], deadline_at="2026-06-11T12:00:00Z")
    free = task(client, "Not linked", deadline_at="2026-06-11T15:00:00Z")
    during = mk_session(
        client, t["id"], "2026-06-11T10:30:00Z", "2026-06-11T11:00:00Z", allow_conflict=True
    )
    before = mk_session(client, t["id"], "2026-06-10T18:00:00Z", "2026-06-10T19:00:00Z")
    assert during.status_code == 201 and before.status_code == 201, during.text
    view = client.get(
        f"{P}/calendar", params={"start": "2026-06-10T00:00:00Z", "end": "2026-06-12T00:00:00Z"}
    ).json()
    ids = {(i["kind"], i["id"]) for i in view["items"]}
    assert ("deadline", t["id"]) not in ids  # shown inside the event's "Get ready" list
    assert ("deadline", free["id"]) in ids
    assert ("work_session", during.json()["id"]) not in ids  # inside its own event
    assert ("work_session", before.json()["id"]) in ids  # real reserved time before it
    assert ev_item(view["items"], ev["id"])["linked_total"] == 1
    # no conflict is reported between an event and a hidden session for its own task
    assert not view["conflicts"]
    # unlinking brings the deadline back
    client.patch(f"{P}/tasks/{t['id']}", json={"event_id": None})
    view = client.get(
        f"{P}/calendar", params={"start": "2026-06-10T00:00:00Z", "end": "2026-06-12T00:00:00Z"}
    ).json()
    assert ("deadline", t["id"]) in {(i["kind"], i["id"]) for i in view["items"]}
