from util import P, mk_event, mk_session, mk_task


def set_prefs(client, **kw):
    r = client.patch(f"{P}/preferences", json=kw)
    assert r.status_code == 200, r.text


def test_recurring_event_expansion_across_dst_jerusalem(client):
    # Fri 2026-03-20 09:00 IST (UTC+2); DST starts Fri 2026-03-27 02:00 -> 09:00 IDT = 06:00Z
    ev = mk_event(
        client, "2026-03-20T07:00:00Z", "2026-03-20T08:00:00Z",
        recurrence_rule="FREQ=WEEKLY;COUNT=3", timezone="Asia/Jerusalem",
    )  # fmt: skip
    r = client.get(
        f"{P}/events/occurrences",
        params={"start": "2026-03-19T00:00:00Z", "end": "2026-04-30T00:00:00Z"},
    )
    starts = [o["start_at"] for o in r.json()]
    ends = [o["end_at"] for o in r.json()]
    assert starts == ["2026-03-20T07:00:00Z", "2026-03-27T06:00:00Z", "2026-04-03T06:00:00Z"]
    assert ends[1] == "2026-03-27T07:00:00Z"  # still one hour long
    assert all(o["event_id"] == ev["id"] and o["is_recurring"] for o in r.json())
    # range narrower than the series
    r = client.get(
        f"{P}/events/occurrences",
        params={"start": "2026-03-27T00:00:00Z", "end": "2026-03-28T00:00:00Z"},
    )
    assert [o["start_at"] for o in r.json()] == ["2026-03-27T06:00:00Z"]


def test_recurring_event_expansion_autumn_dst(client):
    # DST ends Sun 2026-10-25: 09:00 IDT (06:00Z) on Oct 20 -> 09:00 IST (07:00Z) on Oct 27
    mk_event(
        client, "2026-10-20T06:00:00Z", "2026-10-20T07:00:00Z",
        recurrence_rule="FREQ=WEEKLY", timezone="Asia/Jerusalem",
    )  # fmt: skip
    r = client.get(
        f"{P}/events/occurrences",
        params={"start": "2026-10-19T00:00:00Z", "end": "2026-11-05T00:00:00Z"},
    )
    assert [o["start_at"] for o in r.json()] == [
        "2026-10-20T06:00:00Z", "2026-10-27T07:00:00Z", "2026-11-03T07:00:00Z",
    ]  # fmt: skip


def test_event_validation(client):
    base = {"title": "x", "start_at": "2026-06-15T10:00:00Z", "end_at": "2026-06-15T09:00:00Z"}
    assert client.post(f"{P}/events", json=base).status_code == 422  # end before start
    ok = {**base, "end_at": "2026-06-15T11:00:00Z"}
    assert (
        client.post(f"{P}/events", json={**ok, "start_at": "2026-06-15T10:00:00"}).status_code
        == 422
    )
    assert client.post(f"{P}/events", json={**ok, "timezone": "Mars/Base"}).status_code == 422
    assert client.post(f"{P}/events", json={**ok, "recurrence_rule": "FREQ=BAD"}).status_code == 422
    assert client.get(f"{P}/events/occurrences", params={"start": "2026-06-15T10:00:00Z",
        "end": "2026-06-15T09:00:00Z"}).status_code == 422  # fmt: skip


def test_session_conflict_409_then_allow_conflict(client):
    ev = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z", title="Exam")
    t = mk_task(client)
    r = mk_session(client, t["id"], "2026-06-15T10:30:00Z", "2026-06-15T11:30:00Z")
    assert r.status_code == 409
    err = r.json()["error"]
    assert err["code"] == "schedule_conflict"
    assert [c["id"] for c in err["details"]["conflicts"]] == [ev["id"]]
    assert err["details"]["conflicts"][0]["kind"] == "event"
    assert client.get(f"{P}/work-sessions").json() == []  # nothing was created
    # adjacent is not an overlap
    assert (
        mk_session(client, t["id"], "2026-06-15T11:00:00Z", "2026-06-15T12:00:00Z").status_code
        == 201
    )
    # user confirmed
    r = mk_session(
        client, t["id"], "2026-06-15T10:30:00Z", "2026-06-15T10:45:00Z", allow_conflict=True
    )
    assert r.status_code == 201
    # the fixed event is untouched
    after = client.get(f"{P}/events/{ev['id']}").json()
    assert after["start_at"] == ev["start_at"] and after["end_at"] == ev["end_at"]
    audit = client.get(f"{P}/audit", params={"entity": "work_session"}).json()["items"]
    assert any((a["after"] or {}).get("conflict_override") for a in audit)


def test_event_overlap_and_move_conflicts(client):
    mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z")
    body = {
        "title": "Dentist",
        "start_at": "2026-06-15T10:30:00Z",
        "end_at": "2026-06-15T11:30:00Z",
    }
    assert client.post(f"{P}/events", json=body).status_code == 409
    assert client.post(f"{P}/events", json={**body, "allow_conflict": True}).status_code == 201
    other = mk_event(client, "2026-06-16T10:00:00Z", "2026-06-16T11:00:00Z")
    move = {"start_at": "2026-06-15T10:00:00Z", "end_at": "2026-06-15T11:00:00Z"}
    r = client.patch(f"{P}/events/{other['id']}", json=move)
    assert r.status_code == 409 and len(r.json()["error"]["details"]["conflicts"]) == 2
    # moving a session onto the event is refused too
    t = mk_task(client)
    s = mk_session(client, t["id"], "2026-06-17T10:00:00Z", "2026-06-17T11:00:00Z").json()
    r = client.patch(f"{P}/work-sessions/{s['id']}", json=move)
    assert r.status_code == 409


def test_recurring_event_occurrence_conflicts_with_session(client):
    mk_event(client, "2026-06-01T10:00:00Z", "2026-06-01T11:00:00Z", recurrence_rule="FREQ=WEEKLY")
    t = mk_task(client)
    # 2026-06-15 is a Monday, same weekday as the series start
    r = mk_session(client, t["id"], "2026-06-15T10:00:00Z", "2026-06-15T10:30:00Z")
    assert r.status_code == 409


def test_flexible_and_all_day_events_do_not_conflict(client):
    mk_event(client, "2026-06-15T00:00:00Z", "2026-06-16T00:00:00Z", all_day=True)
    mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z", is_fixed=False)
    t = mk_task(client)
    assert (
        mk_session(client, t["id"], "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z").status_code
        == 201
    )


def test_availability_and_find(client):
    set_prefs(client, timezone="Asia/Jerusalem", work_start="09:00", work_end="17:00")
    rng = {"start": "2026-06-10T00:00:00Z", "end": "2026-06-11T00:00:00Z"}  # Wed, 06:00Z-14:00Z
    r = client.get(f"{P}/availability", params={**rng, "slot_minutes": 60})
    assert r.status_code == 200 and len(r.json()["slots"]) == 8
    assert r.json()["slots"][0]["start_at"] == "2026-06-10T06:00:00Z"
    mk_event(client, "2026-06-10T07:00:00Z", "2026-06-10T08:30:00Z")
    r = client.get(f"{P}/availability", params={**rng, "slot_minutes": 60})
    starts = [s["start_at"] for s in r.json()["slots"]]
    assert starts[:2] == ["2026-06-10T06:00:00Z", "2026-06-10T09:00:00Z"] and len(starts) == 6
    r = client.get(f"{P}/availability", params={**rng, "slot_minutes": 30})
    assert len(r.json()["slots"]) == 13
    # sessions block time too
    t = mk_task(client)
    mk_session(client, t["id"], "2026-06-10T09:00:00Z", "2026-06-10T10:00:00Z")
    r = client.get(f"{P}/availability", params={**rng, "slot_minutes": 60})
    assert len(r.json()["slots"]) == 5
    assert client.get(f"{P}/availability", params={**rng, "slot_minutes": 20}).status_code == 422
    find = {"duration_minutes": 120, "start": rng["start"], "end": rng["end"], "slot_minutes": 30}
    r = client.post(f"{P}/availability/find", json=find).json()
    assert r["status"] == "ok" and r["candidates"][0]["start_at"] == "2026-06-10T10:00:00Z"
    assert r["candidates"][0]["end_at"] == "2026-06-10T12:00:00Z"


def test_find_reports_impossible_without_inventing_time(client):
    set_prefs(client, timezone="Asia/Jerusalem", work_start="09:00", work_end="17:00")
    mk_event(client, "2026-06-10T07:00:00Z", "2026-06-10T08:30:00Z")
    rng = {"start": "2026-06-10T00:00:00Z", "end": "2026-06-11T00:00:00Z"}
    # free: 06:00-07:00 and 08:30-14:00 -> 390 min total, longest 330
    r = client.post(f"{P}/availability/find", json={"duration_minutes": 600, **rng}).json()
    imp = r["impossible"]
    assert r["status"] == "impossible" and r["candidates"] == []
    assert imp["available_minutes"] == 390 and imp["longest_block_minutes"] == 330
    assert imp["shortfall_minutes"] == 270 and imp["reasons"] == ["insufficient_total_free_time"]
    r = client.post(f"{P}/availability/find", json={"duration_minutes": 360, **rng}).json()
    assert r["impossible"]["reasons"] == ["no_contiguous_block_long_enough"]
    assert r["impossible"]["shortfall_minutes"] == 30
    sat = {"start": "2026-06-13T00:00:00Z", "end": "2026-06-14T00:00:00Z"}
    r = client.post(f"{P}/availability/find", json={"duration_minutes": 30, **sat}).json()
    assert r["impossible"]["reasons"] == ["no_work_hours_in_range"]


def test_calendar_view_has_status_and_deadline_markers(client):
    t = mk_task(client, title="Thesis", kind="assignment", deadline_at="2026-06-16T09:00:00Z")
    ev = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z")
    mk_session(client, t["id"], "2026-06-15T10:30:00Z", "2026-06-15T11:30:00Z", allow_conflict=True)
    mk_session(client, t["id"], "2026-06-10T08:00:00Z", "2026-06-10T09:00:00Z")
    r = client.get(f"{P}/calendar", params={"start": "2026-06-10T00:00:00Z",
        "end": "2026-06-17T00:00:00Z"})  # fmt: skip
    assert r.status_code == 200
    items = r.json()["items"]
    by_kind = {(i["kind"], i["status"]) for i in items}
    assert ("event", "scheduled") in by_kind
    assert ("work_session", "planned") in by_kind and ("work_session", "missed") in by_kind
    assert ("deadline", "pending") in by_kind  # missed session did not change the task
    assert len(r.json()["conflicts"]) == 1
    pair = r.json()["conflicts"][0]
    assert ev["id"] in {pair["a"]["id"], pair["b"]["id"]}
    assert client.get(f"{P}/calendar", params={"start": "2026-06-10T00:00:00Z",
        "end": "2028-06-17T00:00:00Z"}).status_code == 422  # fmt: skip


def test_cancel_and_restore_an_event(client):
    ev = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z", title="Lecture")
    assert ev["status"] == "scheduled"
    client.post(
        f"{P}/reminders",
        json={"target_type": "event", "target_id": ev["id"], "offset_minutes": 10},
    )
    due = {"until": "2026-07-01T00:00:00Z"}
    assert len(client.get(f"{P}/reminders/due", params=due).json()["items"]) == 1

    r = client.patch(f"{P}/events/{ev['id']}", json={"status": "canceled"})
    assert r.status_code == 200 and r.json()["status"] == "canceled"
    window = {"start": "2026-06-15T00:00:00Z", "end": "2026-06-16T00:00:00Z"}
    cal = client.get(f"{P}/calendar", params=window).json()
    shown = [i for i in cal["items"] if i["kind"] == "event"]
    assert [i["status"] for i in shown] == ["canceled"]  # kept, marked canceled
    assert client.get(f"{P}/reminders/due", params=due).json()["items"] == []  # reminders stop
    # a canceled event frees its time: no conflict for a new event in the same slot
    other = mk_event(client, "2026-06-15T10:00:00Z", "2026-06-15T11:00:00Z", title="Other")
    assert cal["conflicts"] == []
    # undo is blocked only by a real conflict, and allowed when asked
    r = client.patch(f"{P}/events/{ev['id']}", json={"status": "scheduled"})
    assert r.status_code == 409
    r = client.patch(f"{P}/events/{ev['id']}", json={"status": "scheduled", "allow_conflict": True})
    assert r.status_code == 200 and r.json()["status"] == "scheduled"
    assert other["status"] == "scheduled"
    assert len(client.get(f"{P}/reminders/due", params=due).json()["items"]) == 1
