from util import P, mk_event, mk_session, mk_task

DEADLINE = "2026-06-12T17:00:00Z"  # Friday; "now" in tests is Wednesday 2026-06-10 12:00Z


def suggest(client, task_id, **kw):
    r = client.post(f"{P}/schedule/suggestions", json={"task_id": task_id, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def test_suggestion_fits_around_fixed_event_and_creates_nothing(client):
    task = mk_task(client, deadline_at=DEADLINE, estimated_minutes=180)
    ev = mk_event(client, "2026-06-10T13:00:00Z", "2026-06-10T15:00:00Z")
    out = suggest(client, task["id"])
    assert out["status"] == "complete" and out["proposed_minutes"] == 180
    assert out["remaining_minutes"] == 180 and out["infeasibility"] is None
    spans = [(p["start_at"], p["end_at"], p["minutes"]) for p in out["proposals"]]
    assert spans == [
        ("2026-06-10T12:00:00Z", "2026-06-10T13:00:00Z", 60),
        ("2026-06-10T15:00:00Z", "2026-06-10T17:00:00Z", 120),
    ]
    assert client.get(f"{P}/work-sessions").json() == []  # proposals only
    assert client.get(f"{P}/events/{ev['id']}").json()["start_at"] == ev["start_at"]
    assert all(p["end_at"] <= DEADLINE for p in out["proposals"])


def test_infeasibility_report_instead_of_invented_time(client):
    task = mk_task(client, deadline_at="2026-06-11T17:00:00Z", estimated_minutes=2400)
    out = suggest(client, task["id"])
    assert out["status"] == "partial"
    inf = out["infeasibility"]
    # Wed 12:00-17:00 (300) + Thu 09:00-17:00 (480) = 780 available
    assert out["proposed_minutes"] == 780 and inf["available_minutes"] == 780
    assert inf["shortfall_minutes"] == 2400 - 780 and inf["reasons"] == ["insufficient_free_time"]
    assert all(p["end_at"] <= "2026-06-11T17:00:00Z" for p in out["proposals"])

    late = mk_task(client, title="late", deadline_at="2026-06-01T10:00:00Z", estimated_minutes=60)
    out = suggest(client, late["id"])
    assert out["status"] == "infeasible" and out["proposals"] == []
    assert out["infeasibility"]["shortfall_minutes"] == 60
    assert out["infeasibility"]["reasons"] == ["no_time_before_deadline"]


def test_blocked_by_fixed_events_reports_no_free_time(client):
    task = mk_task(client, deadline_at="2026-06-10T17:00:00Z", estimated_minutes=60)
    mk_event(client, "2026-06-10T08:00:00Z", "2026-06-10T18:00:00Z")
    out = suggest(client, task["id"])
    assert out["status"] == "infeasible"
    assert out["infeasibility"]["reasons"] == ["no_free_time_in_range"]
    assert out["infeasibility"]["shortfall_minutes"] == 60


def test_estimate_required_and_remaining_override(client):
    task = mk_task(client, deadline_at=DEADLINE)
    r = client.post(f"{P}/schedule/suggestions", json={"task_id": task["id"]})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"
    out = suggest(client, task["id"], remaining_minutes=90)
    assert out["status"] == "complete" and out["proposed_minutes"] == 90
    assert out["estimated_minutes"] is None
    assert client.post(f"{P}/schedule/suggestions", json={"task_id": "x"}).status_code == 404
    bad = client.post(
        f"{P}/schedule/suggestions",
        json={"task_id": task["id"], "min_session_minutes": 60, "max_session_minutes": 30},
    )
    assert bad.status_code == 422


def test_existing_sessions_count_and_block_time(client):
    task = mk_task(client, deadline_at=DEADLINE, estimated_minutes=120)
    assert (
        mk_session(client, task["id"], "2026-06-10T12:00:00Z", "2026-06-10T13:00:00Z").status_code
        == 201
    )
    out = suggest(client, task["id"])
    assert out["already_planned_minutes"] == 60 and out["remaining_minutes"] == 60
    assert out["proposals"][0]["start_at"] == "2026-06-10T13:00:00Z"  # not on top of the session
    full = mk_task(client, title="full", deadline_at=DEADLINE, estimated_minutes=60)
    mk_session(client, full["id"], "2026-06-10T13:00:00Z", "2026-06-10T14:00:00Z")
    out = suggest(client, full["id"])
    assert out["status"] == "nothing_to_schedule" and out["proposals"] == []


def test_not_schedulable_and_no_deadline_window(client):
    done = mk_task(client, estimated_minutes=30)
    client.post(f"{P}/tasks/{done['id']}/transition", json={"to": "completed"})
    r = client.post(f"{P}/schedule/suggestions", json={"task_id": done["id"]})
    assert r.status_code == 409 and r.json()["error"]["code"] == "task_not_schedulable"
    open_task = mk_task(client, title="open", estimated_minutes=40_000)
    out = suggest(client, open_task["id"], horizon_days=3)
    assert out["deadline_at"] is None and out["window_end"] == "2026-06-13T12:00:00Z"
    assert "search_window_limited_no_deadline" in out["infeasibility"]["reasons"]


def test_preferences_and_buffer_shape_proposals(client):
    task = mk_task(client, deadline_at=DEADLINE, estimated_minutes=60)
    assert (
        client.patch(f"{P}/preferences", json={"preferred_time_of_day": "evening"}).status_code
        == 200
    )
    assert client.get(f"{P}/preferences").json()["preferred_time_of_day"] == "evening"
    client.patch(f"{P}/preferences", json={"work_end": "20:00"})
    out = suggest(client, task["id"])
    assert out["proposals"][0]["start_at"] == "2026-06-10T17:00:00Z"
    out = suggest(client, task["id"], preferred_time_of_day="morning")
    assert out["proposals"][0]["start_at"] == "2026-06-11T09:00:00Z"  # first morning in range
    assert (
        client.patch(f"{P}/preferences", json={"preferred_time_of_day": "noon"}).status_code == 422
    )
    client.patch(f"{P}/preferences", json={"preferred_time_of_day": "any"})
    big = mk_task(client, title="big", deadline_at=DEADLINE, estimated_minutes=240)
    out = suggest(client, big["id"], buffer_minutes=30, max_session_minutes=60)
    starts = [p["start_at"] for p in out["proposals"]]
    assert starts[:3] == ["2026-06-10T12:00:00Z", "2026-06-10T13:30:00Z", "2026-06-10T15:00:00Z"]


def test_confirm_creates_sessions_atomically_and_rechecks(client):
    task = mk_task(client, deadline_at=DEADLINE, estimated_minutes=120)
    out = suggest(client, task["id"], max_session_minutes=60)
    chosen = [{"start_at": p["start_at"], "end_at": p["end_at"]} for p in out["proposals"]]
    assert len(chosen) == 2
    # a fixed event appears after the suggestion: confirm must refuse and create nothing
    mk_event(client, chosen[1]["start_at"], chosen[1]["end_at"])
    r = client.post(
        f"{P}/schedule/suggestions/confirm", json={"task_id": task["id"], "sessions": chosen}
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "schedule_conflict"
    assert client.get(f"{P}/work-sessions").json() == []
    out = suggest(client, task["id"], max_session_minutes=60)
    chosen = [{"start_at": p["start_at"], "end_at": p["end_at"]} for p in out["proposals"]]
    r = client.post(
        f"{P}/schedule/suggestions/confirm", json={"task_id": task["id"], "sessions": chosen}
    )
    assert r.status_code == 201, r.text
    created = r.json()["created"]
    assert [c["status"] for c in created] == ["planned", "planned"]
    assert (
        client.get(
            f"{P}/calendar", params={"start": "2026-06-10T00:00:00Z", "end": "2026-06-14T00:00:00Z"}
        ).json()["conflicts"]
        == []
    )
    audit = client.get(f"{P}/audit", params={"entity": "work_session"}).json()["items"]
    assert len(audit) == 2 and all(a["after"]["origin"] == "suggestion" for a in audit)
    # nothing left to plan
    assert suggest(client, task["id"])["status"] == "nothing_to_schedule"


def test_confirm_validation(client):
    task = mk_task(client, deadline_at=DEADLINE, estimated_minutes=60)

    def post(sessions, tid=None):
        return client.post(
            f"{P}/schedule/suggestions/confirm",
            json={"task_id": tid or task["id"], "sessions": sessions},
        )

    s = lambda a, b: {"start_at": a, "end_at": b}  # noqa: E731
    assert post([]).status_code == 422
    assert post([s("2026-06-10T10:00:00Z", "2026-06-10T11:00:00Z")]).status_code == 422  # past
    assert (
        post([s("2026-06-12T16:00:00Z", "2026-06-12T18:00:00Z")]).status_code == 422
    )  # > deadline
    assert post([s("2026-06-11T10:00:00Z", "2026-06-11T09:00:00Z")]).status_code == 422
    overlap = [
        s("2026-06-11T09:00:00Z", "2026-06-11T10:00:00Z"),
        s("2026-06-11T09:30:00Z", "2026-06-11T10:30:00Z"),
    ]
    assert post(overlap).status_code == 422
    assert post([s("2026-06-11T09:00:00Z", "2026-06-11T10:00:00")]).status_code == 422  # naive
    assert post([s("2026-06-11T09:00:00Z", "2026-06-11T10:00:00Z")], "missing").status_code == 404
    assert client.get(f"{P}/work-sessions").json() == []
    client.post(f"{P}/tasks/{task['id']}/transition", json={"to": "canceled"})
    r = post([s("2026-06-11T09:00:00Z", "2026-06-11T10:00:00Z")])
    assert r.status_code == 409 and r.json()["error"]["code"] == "task_not_schedulable"
