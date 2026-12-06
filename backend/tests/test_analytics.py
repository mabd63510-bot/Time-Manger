"""Analytics summary (Phase 11): deterministic, timezone-aware, fixed clocks across DST."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from util import P, mk_event, mk_session, mk_task

from app.domain.analytics import (
    accuracy,
    local_midnight,
    minutes_by_local_hour,
    streaks,
    top_hours,
    window,
)

JLM = ZoneInfo("Asia/Jerusalem")  # DST: 2026-03-27 02:00 -> 03:00 and 2026-10-25 02:00 -> 01:00


def at(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def summary(client, **params):
    r = client.get(f"{P}/analytics/summary", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def complete(client, task_id: str):
    r = client.post(f"{P}/tasks/{task_id}/transition", json={"to": "completed"})
    assert r.status_code == 200, r.text


def session_done(client, task_id: str, start: str, end: str):
    s = mk_session(client, task_id, start, end)
    assert s.status_code == 201, s.text
    r = client.post(f"{P}/work-sessions/{s.json()['id']}/transition", json={"to": "completed"})
    assert r.status_code == 200, r.text
    return s.json()


# ---- pure helpers -----------------------------------------------------------------------
def test_windows_follow_local_days_across_dst():
    d = date(2026, 3, 27)  # spring forward: a 23 hour day
    _, days, start, end = window(d, "day", "monday", JLM)
    assert (days, start, end) == (1, at("2026-03-26T22:00Z"), at("2026-03-27T21:00Z"))
    assert end - start == timedelta(hours=23)
    _, days, start, end = window(date(2026, 10, 25), "day", "monday", JLM)  # fall back: 25 hours
    assert (start, end) == (at("2026-10-24T21:00Z"), at("2026-10-25T22:00Z"))
    assert end - start == timedelta(hours=25)
    first, days, start, end = window(d, "week", "monday", JLM)
    assert (first, days) == (date(2026, 3, 23), 7)
    assert (start, end) == (at("2026-03-22T22:00Z"), at("2026-03-29T21:00Z"))
    assert end - start == timedelta(hours=167)
    first, _, start, end = window(d, "week", "sunday", JLM)
    assert first == date(2026, 3, 22) and start == at("2026-03-21T22:00Z")
    first, _, _, _ = window(date(2026, 3, 28), "week", "saturday", JLM)
    assert first == date(2026, 3, 28)
    assert local_midnight(date(2026, 1, 1), ZoneInfo("UTC")) == at("2026-01-01T00:00Z")


def test_minutes_by_local_hour_handles_the_repeated_and_skipped_hours():
    _, _, lo, hi = window(date(2026, 10, 25), "day", "monday", JLM)
    # 22:30Z-23:30Z crosses the fall-back at 23:00Z: 01:30..01:59 (+3) then 01:00..01:29 (+2)
    minutes = minutes_by_local_hour(
        [(at("2026-10-24T22:30Z"), at("2026-10-24T23:30Z"))], JLM, lo, hi
    )
    assert minutes[1] == 60 and sum(minutes) == 60
    _, _, lo, hi = window(date(2026, 3, 27), "day", "monday", JLM)
    # 23:30Z (01:30 +2) to 00:30Z (03:30 +3): hour 2 does not exist
    spans = [(at("2026-03-26T23:30Z"), at("2026-03-27T00:30Z"))]
    minutes = minutes_by_local_hour(spans, JLM, lo, hi)
    assert minutes[1] == 30 and minutes[2] == 0 and minutes[3] == 30
    # clipped to the window
    assert (
        sum(
            minutes_by_local_hour([(lo - timedelta(hours=1), lo + timedelta(hours=1))], JLM, lo, hi)
        )
        == 60
    )
    half = ZoneInfo("Asia/Kolkata")  # +05:30: hour boundaries are not on UTC hours
    m = minutes_by_local_hour(
        [(at("2026-06-10T00:00Z"), at("2026-06-10T01:00Z"))],
        half,
        at("2026-06-09T00:00Z"),
        at("2026-06-11T00:00Z"),
    )
    assert m[5] == 30 and m[6] == 30


def test_top_hours_streaks_and_accuracy():
    minutes = [0] * 24
    minutes[9], minutes[11], minutes[14] = 45, 60, 45
    assert top_hours(minutes) == [11, 9, 14] and top_hours([0] * 24) == []
    days = {
        date(2026, 3, 25),
        date(2026, 3, 26),
        date(2026, 3, 27),
        date(2026, 3, 20),
        date(2026, 3, 21),
    }
    assert streaks(days, date(2026, 3, 27)) == (3, 3)
    assert streaks(days, date(2026, 3, 28)) == (0, 3)  # nothing yesterday... today ended the streak
    assert streaks(set(), date(2026, 3, 27)) == (0, 0)
    assert accuracy(60, 75) == (1.25, "under_estimated")
    assert accuracy(60, 30) == (0.5, "over_estimated")
    assert accuracy(60, 62) == (1.03, "accurate")
    assert accuracy(0, 10) == (None, "unknown")


# ---- the endpoint, end to end -----------------------------------------------------------
@pytest.fixture
def jerusalem(client, clock):
    assert client.patch(f"{P}/preferences", json={"timezone": "Asia/Jerusalem"}).status_code == 200
    return client


def build_day(client, clock):
    """Friday 2026-03-27 (spring-forward day) plus two earlier completions for the streak."""
    clock.set(at("2026-03-25T10:00Z"))
    complete(client, mk_task(client, title="E")["id"])
    clock.set(at("2026-03-26T10:00Z"))
    complete(client, mk_task(client, title="F")["id"])
    clock.set(at("2026-03-27T14:00Z"))
    a = mk_task(client, title="A", category="Study", estimated_minutes=60,
                deadline_at="2026-03-27T15:00Z")  # fmt: skip
    session_done(client, a["id"], "2026-03-27T06:00:00Z", "2026-03-27T06:45:00Z")  # 09:00 local
    session_done(client, a["id"], "2026-03-27T07:00:00Z", "2026-03-27T07:30:00Z")  # 10:00 local
    complete(client, a["id"])  # on time (14:00Z, deadline 15:00Z)
    clock.set(at("2026-03-27T18:00Z"))
    b = mk_task(client, title="B", deadline_at="2026-03-27T10:00:00Z", estimated_minutes=30)
    mk_session(client, b["id"], "2026-03-27T08:00:00Z", "2026-03-27T09:00:00Z")  # 11:00, never done
    c = mk_task(client, title="C")
    client.post(f"{P}/tasks/{c['id']}/transition", json={"to": "canceled"})
    d = mk_task(client, title="D", deadline_at="2026-03-27T16:00:00Z", estimated_minutes=20)
    complete(client, d["id"])  # 18:00Z is after the 16:00Z deadline: late
    mk_event(client, "2026-03-27T09:00:00Z", "2026-03-27T10:30:00Z", title="Lecture")  # 12:00-13:30
    clock.set(at("2026-03-27T21:30Z"))  # 00:30 local on Saturday: the next local day
    complete(client, mk_task(client, title="G")["id"])
    return a, b


def test_day_summary_is_timezone_aware_across_the_dst_change(jerusalem, clock):
    build_day(jerusalem, clock)
    s = summary(jerusalem, range="day", date="2026-03-27")
    assert s["range"] == "day" and s["timezone"] == "Asia/Jerusalem" and s["date"] == "2026-03-27"
    assert s["start_at"] == "2026-03-26T22:00:00Z" and s["end_at"] == "2026-03-27T21:00:00Z"
    # A (14:00Z) and D (18:00Z) completed that local day; G is 00:30 Saturday; E, F earlier
    assert s["tasks"] == {"completed": 2, "canceled": 1, "missed": 1, "due": 3}
    assert s["time"] == {
        "planned_minutes": 135, "actual_minutes": 75, "missed_session_minutes": 60,
        "planned_sessions": 3, "completed_sessions": 2, "missed_sessions": 1,
        "canceled_sessions": 0,
    }  # fmt: skip
    # deadlines: A met, D late, B missed; the missed SESSION of B is not what decided it
    assert s["deadlines"] == {"met": 1, "completed_late": 1, "missed": 1, "open": 0, "total": 3}
    acc = s["estimate_accuracy"]
    assert acc["categories"] == [
        {"category": "Study", "tasks": 1, "estimated_minutes": 60, "actual_minutes": 75,
         "ratio": 1.25, "verdict": "under_estimated"},
    ]  # fmt: skip
    assert acc["without_sessions"] == 1  # D has an estimate but no completed session
    assert acc["overall"]["ratio"] == 1.25
    hours = {h["hour"]: h for h in s["busiest_hours"]["hours"]}
    assert len(s["busiest_hours"]["hours"]) == 24
    assert hours[9]["work_minutes"] == 45 and hours[10]["work_minutes"] == 30
    assert hours[11]["work_minutes"] == 60 and hours[11]["event_minutes"] == 0
    assert hours[12]["event_minutes"] == 60 and hours[13]["event_minutes"] == 30
    assert hours[2]["total_minutes"] == 0
    assert s["busiest_hours"]["top"] == [11, 12, 9]
    assert s["streaks"] == {"current_days": 3, "longest_days": 3, "as_of": "2026-03-27"}


def test_a_task_finished_after_local_midnight_belongs_to_the_next_local_day(jerusalem, clock):
    build_day(jerusalem, clock)
    nxt = summary(jerusalem, range="day", date="2026-03-28")
    assert nxt["tasks"]["completed"] == 1  # G at 21:30Z = 00:30 (+3)
    assert nxt["start_at"] == "2026-03-27T21:00:00Z" and nxt["end_at"] == "2026-03-28T21:00:00Z"
    assert nxt["streaks"]["current_days"] == 4 and nxt["streaks"]["longest_days"] == 4
    before = summary(jerusalem, range="day", date="2026-03-26")
    assert before["tasks"]["completed"] == 1  # F
    assert before["start_at"] == "2026-03-25T22:00:00Z"  # still +02:00 the day before the change


def test_week_summary_uses_the_week_start_preference(jerusalem, clock):
    build_day(jerusalem, clock)
    mon = summary(jerusalem, range="week", date="2026-03-27")
    assert mon["date"] == "2026-03-23" and mon["days"] == 7 and mon["week_start"] == "monday"
    assert mon["start_at"] == "2026-03-22T22:00:00Z" and mon["end_at"] == "2026-03-29T21:00:00Z"
    assert mon["tasks"]["completed"] == 5  # E, F, A, D, G
    assert mon["time"]["planned_minutes"] == 135
    jerusalem.patch(f"{P}/preferences", json={"week_start": "sunday"})
    sun = summary(jerusalem, range="week", date="2026-03-27")
    assert sun["date"] == "2026-03-22" and sun["start_at"] == "2026-03-21T22:00:00Z"
    assert sun["end_at"] == "2026-03-28T21:00:00Z"
    assert sun["tasks"]["completed"] == 5  # G (Saturday 00:30 local) is inside this week
    assert sun["streaks"]["as_of"] == "2026-03-28"  # last day of the week (it is that day, local)


def test_fall_back_day_has_25_hours_and_the_repeated_hour_adds_up(jerusalem, clock):
    clock.set(at("2026-10-20T09:00Z"))
    t = mk_task(jerusalem, title="Late shift")
    mk_session(jerusalem, t["id"], "2026-10-24T22:30:00Z", "2026-10-24T23:30:00Z")
    s = summary(jerusalem, range="day", date="2026-10-25")
    assert s["start_at"] == "2026-10-24T21:00:00Z" and s["end_at"] == "2026-10-25T22:00:00Z"
    assert s["busiest_hours"]["hours"][1]["work_minutes"] == 60  # both passes through 01:xx
    assert s["time"]["planned_minutes"] == 60


def test_default_date_is_today_in_the_users_zone(jerusalem, clock):
    clock.set(at("2026-03-27T22:30Z"))  # 01:30 on Saturday 03-28 in Jerusalem, still Friday in UTC
    assert summary(jerusalem)["date"] == "2026-03-28"
    jerusalem.patch(f"{P}/preferences", json={"timezone": "UTC"})
    assert summary(jerusalem)["date"] == "2026-03-27"


def test_empty_workspace_gives_zeros_not_errors(client):
    s = summary(client, range="week")
    assert s["tasks"] == {"completed": 0, "canceled": 0, "missed": 0, "due": 0}
    assert s["time"]["planned_minutes"] == 0 and s["estimate_accuracy"]["categories"] == []
    assert s["estimate_accuracy"]["overall"]["ratio"] is None
    assert s["deadlines"]["total"] == 0 and s["busiest_hours"]["top"] == []
    assert s["streaks"]["current_days"] == 0 and len(s["busiest_hours"]["hours"]) == 24


def test_a_missed_session_never_marks_the_deadline_missed(client, clock):
    t = mk_task(client, title="Essay", deadline_at="2026-06-20T12:00:00Z")
    mk_session(client, t["id"], "2026-06-10T14:00:00Z", "2026-06-10T15:00:00Z")
    clock.set(at("2026-06-10T16:00:00Z"))  # the session end passed, the deadline did not
    s = summary(client, range="day", date="2026-06-10")
    assert s["time"]["missed_sessions"] == 1 and s["time"]["missed_session_minutes"] == 60
    assert s["deadlines"]["total"] == 0 and s["tasks"]["missed"] == 0
    s2 = summary(client, range="day", date="2026-06-20")
    assert s2["deadlines"] == {"met": 0, "completed_late": 0, "missed": 0, "open": 1, "total": 1}


def test_validation_and_auth(client, raw_client):
    assert client.get(f"{P}/analytics/summary", params={"range": "year"}).status_code == 422
    assert client.get(f"{P}/analytics/summary", params={"date": "nope"}).status_code == 422
    assert client.get(f"{P}/analytics/summary", params={"date": "1900-01-01"}).status_code == 422
    assert raw_client.get(f"{P}/analytics/summary").status_code == 401


def test_summary_contains_no_free_text(client):
    mk_task(client, title="Secret title", category="Secret category")
    body = client.get(f"{P}/analytics/summary").text
    assert "Secret title" not in body


# ---- month / quarter windows, daily series and categories (dashboard) --------------------
def test_month_and_quarter_windows_are_calendar_months():
    first, days, start, end = window(date(2026, 3, 27), "month", "monday", JLM)
    assert (first, days) == (date(2026, 3, 1), 31)
    assert (start, end) == (at("2026-02-28T22:00Z"), at("2026-03-31T21:00Z"))  # DST inside
    first, days, _, _ = window(date(2026, 1, 15), "quarter", "monday", JLM)
    assert (first, days) == (date(2025, 11, 1), 92)  # crosses the year: Nov, Dec, Jan
    first, days, _, _ = window(date(2026, 3, 27), "quarter", "monday", JLM)
    assert (first, days) == (date(2026, 1, 1), 90)
    assert window(date(2024, 2, 10), "month", "monday", JLM)[1] == 29  # leap year


def test_daily_series_and_categories_for_a_week(jerusalem, clock):
    build_day(jerusalem, clock)
    s = summary(jerusalem, range="week", date="2026-03-27")
    daily = {d["day"]: d for d in s["daily"]}
    assert len(s["daily"]) == 7 and list(daily)[0] == "2026-03-23"
    assert daily["2026-03-27"] == {
        "day": "2026-03-27", "planned_minutes": 135, "actual_minutes": 75, "tasks_completed": 2,
    }  # fmt: skip
    assert daily["2026-03-25"]["tasks_completed"] == 1
    assert daily["2026-03-26"]["tasks_completed"] == 1
    assert daily["2026-03-28"]["tasks_completed"] == 1  # G, 00:30 local
    assert sum(d["tasks_completed"] for d in s["daily"]) == s["tasks"]["completed"]
    assert s["categories"] == [
        {"category": "Study", "minutes": 75, "tasks_completed": 1},
        {"category": None, "minutes": 0, "tasks_completed": 4},
    ]


def test_month_and_quarter_summaries(jerusalem, clock):
    build_day(jerusalem, clock)
    m = summary(jerusalem, range="month", date="2026-03-10")
    assert m["date"] == "2026-03-01" and m["days"] == 31 and len(m["daily"]) == 31
    assert m["tasks"]["completed"] == 5
    q = summary(jerusalem, range="quarter", date="2026-03-10")
    assert q["date"] == "2026-01-01" and q["days"] == 90 and len(q["daily"]) == 90
    assert q["tasks"]["completed"] == 5
    assert sum(d["actual_minutes"] for d in q["daily"]) == q["time"]["actual_minutes"] == 75


def test_empty_range_has_a_zero_filled_series(client):
    s = summary(client, range="month", date="2026-02-10")
    assert len(s["daily"]) == 28 and all(d["planned_minutes"] == 0 for d in s["daily"])
    assert s["categories"] == []
