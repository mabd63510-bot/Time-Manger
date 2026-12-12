"""Event finder: timetables and dated lines -> suggestions -> the events the user picks."""

from datetime import date, time

from app.ingestion.event_finder import clean_title, find_events, time_range, weekday_cell
from tests.samples import make_docx, make_xlsx

P = "/api/v1"
OCTET = {"Content-Type": "application/octet-stream"}


def summary(text: str) -> list[tuple[str, str, str, str, str]]:
    return [
        (
            e.title,
            e.weekday_code or e.on_date.isoformat(),  # type: ignore[union-attr]
            e.start.strftime("%H:%M") if e.start else "",
            e.end.strftime("%H:%M") if e.end else "",
            e.repeat,
        )
        for e in find_events(text)
    ]


# ---- the finder itself (no database) -----------------------------------------------------------
def test_day_grid_merges_a_class_that_spans_two_rows():
    text = (
        "# 2027\n\tSunday\tMonday\tTuesday\n"
        "08:00-09:00\tCalculus\t\tPhysics\n"
        "09:00-10:00\tCalculus\tEnglish\t\n"
        "10:00-11:00\t\tEnglish\tLab\n"
    )
    assert sorted(summary(text)) == sorted(
        [
            ("Calculus", "SU", "08:00", "10:00", "weekly"),
            ("English", "MO", "09:00", "11:00", "weekly"),
            ("Physics", "TU", "08:00", "09:00", "weekly"),
            ("Lab", "TU", "10:00", "11:00", "weekly"),
        ]
    )


def test_hebrew_grid_with_start_times_only_uses_the_next_row_as_the_end():
    text = "\tראשון\tשני\n8:30\tמבוא למחשבים\t\n9:30\tמבוא למחשבים\tאנגלית\n"
    assert sorted(summary(text)) == sorted(
        [
            ("מבוא למחשבים", "SU", "08:30", "10:30", "weekly"),
            ("אנגלית", "MO", "09:30", "10:30", "weekly"),
        ]
    )


def test_time_grid_and_row_per_class_layouts():
    grid = "\t08:00-10:00\t10:00-12:00\nSunday\tMath\tArt\nWednesday\t\tMath\n"
    assert ("Math", "WE", "10:00", "12:00", "weekly") in summary(grid)
    assert ("Art", "SU", "10:00", "12:00", "weekly") in summary(grid)
    rows = (
        "Day\tTime\tCourse\tRoom\nSunday\t10:00:00\tAlgebra\tB-201\n"
        "Monday\t12:00 - 13:30\tHistory\tA-10\n"
    )
    assert summary(rows) == [
        ("History A-10", "MO", "12:00", "13:30", "weekly"),
        ("Algebra B-201", "SU", "10:00", "11:00", "weekly"),
    ]


def test_pasted_text_in_three_languages_and_dated_lines():
    text = (
        "Hi all,\nThe exam is on 12/01/2027 at 09:00 - 11:00 in hall 3.\n"
        "Every Monday 18:00 gym\nProject meeting 2027-01-20\n"
        "יום שלישי 20:30 חוג ציור\nالأحد 17:00 درس عربي\n"
    )
    got = summary(text)
    assert ("gym", "MO", "18:00", "19:00", "weekly") in got
    assert ("חוג ציור", "TU", "20:30", "21:30", "weekly") in got
    assert ("درس عربي", "SU", "17:00", "18:00", "weekly") in got
    assert ("The exam in hall 3", "2027-01-12", "09:00", "11:00", "once") in got
    assert ("Project meeting", "2027-01-20", "", "", "once") in got  # all day


def test_nothing_is_invented():
    assert (
        find_events("hello world\n1234\n10:00\nMonday\nMeeting on 2027-01-01 or 2027-01-02") == []
    )
    assert find_events("") == []


def test_the_same_class_twice_is_one_suggestion_with_a_count():
    events = find_events("Monday 10:00 Yoga\nMonday 10:00 Yoga\n")
    assert len(events) == 1 and events[0].count == 2


def test_small_parsers():
    assert time_range("10:00 – 11:30") == (time(10, 0), time(11, 30))
    assert time_range("at 9:05") == (time(9, 5), None)
    assert time_range("2027") is None
    assert (
        weekday_cell("Sunday") == 6 and weekday_cell("ראשון") == 6 and weekday_cell("יום ב'") == 0
    )
    assert weekday_cell("الإثنين") == 0 and weekday_cell("Calculus") is None
    assert clean_title("Every Monday at 18:00 - gym") == "gym"


# ---- API ---------------------------------------------------------------------------------------
def _jerusalem(client):
    assert client.patch(f"{P}/preferences", json={"timezone": "Asia/Jerusalem"}).status_code == 200


def _upload(client, data: bytes, name: str) -> str:
    r = client.post(f"{P}/imports/files", params={"filename": name}, content=data, headers=OCTET)
    assert r.status_code == 201, r.text
    return r.json()["result"]["documents"][0]


def test_timetable_spreadsheet_found_added_and_then_marked_as_existing(client):
    _jerusalem(client)
    xlsx = make_xlsx(
        {
            "Week": [
                [None, "Sunday", "Monday"],
                ["08:00-10:00", "Calculus", None],
                ["10:00-12:00", None, "Physics"],
            ]
        }
    )
    doc = _upload(client, xlsx, "timetable.xlsx")
    r = client.post(f"{P}/event-finder/documents/{doc}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ai"] == "not_needed"
    found = {(e["title"], e["weekday"], e["start"], e["end"], e["exists"]) for e in body["events"]}
    assert found == {
        ("Calculus", "SU", "08:00", "10:00", False),
        ("Physics", "MO", "10:00", "12:00", False),
    }
    # Finding wrote nothing.
    assert client.get(f"{P}/events").json()["total"] == 0

    items = [
        {k: e[k] for k in ("title", "repeat", "weekday", "date", "start", "end")}
        for e in body["events"]
    ]
    r = client.post(
        f"{P}/event-finder/add",
        json={"items": items, "until": "2026-06-30", "source_item_id": body["source_item_id"]},
    )
    assert r.status_code == 201, r.text
    assert r.json()["created"] == 2
    events = {e["title"]: e for e in client.get(f"{P}/events").json()["items"]}
    calc = events["Calculus"]
    # Today is Wed 2026-06-10: the first Sunday is the 14th, 08:00 in Jerusalem (UTC+3).
    assert calc["start_at"].startswith("2026-06-14T05:00")
    assert calc["recurrence_rule"] == "FREQ=WEEKLY;BYDAY=SU;UNTIL=20260630T205900Z"
    assert calc["is_fixed"] is True

    again = client.post(f"{P}/event-finder/documents/{doc}").json()
    assert all(e["exists"] for e in again["events"])


def test_word_table_and_pasted_text(client):
    _jerusalem(client)
    docx = make_docx(
        ["Course schedule"],
        table=[["Day", "Time", "Course"], ["Tuesday", "14:00-15:30", "Biology"]],
    )
    doc = _upload(client, docx, "schedule.docx")
    events = client.post(f"{P}/event-finder/documents/{doc}").json()["events"]
    assert [(e["title"], e["weekday"], e["start"], e["end"]) for e in events] == [
        ("Biology", "TU", "14:00", "15:30")
    ]

    r = client.post(f"{P}/event-finder/text", json={"text": "Dentist 2026-07-02 16:00-16:30"})
    assert r.status_code == 200
    (ev,) = r.json()["events"]
    assert (ev["title"], ev["repeat"], ev["date"], ev["start"]) == (
        "Dentist",
        "once",
        "2026-07-02",
        "16:00",
    )
    # Pasted text is not stored as a document.
    assert client.get(f"{P}/documents").json()["total"] == 1

    r = client.post(
        f"{P}/event-finder/add",
        json={
            "items": [
                {
                    "title": "Dentist",
                    "repeat": "once",
                    "date": "2026-07-02",
                    "start": "16:00",
                    "end": "16:30",
                }
            ]
        },
    )
    assert r.status_code == 201
    (row,) = [e for e in client.get(f"{P}/events").json()["items"] if e["title"] == "Dentist"]
    assert row["start_at"].startswith("2026-07-02T13:00") and row["recurrence_rule"] is None


def test_prose_without_events_reports_the_ai_state(client):
    r = client.post(
        f"{P}/event-finder/text", json={"text": "Let us meet sometime next week to talk."}
    )
    assert r.status_code == 200
    assert r.json() == {"events": [], "ai": "off", "source_item_id": None}


def test_add_validates_its_input(client):
    def add(**body):
        return client.post(f"{P}/event-finder/add", json=body).status_code

    one = {"title": "X", "repeat": "weekly", "weekday": "MO", "start": "10:00", "end": "11:00"}
    assert add(items=[]) == 422
    assert add(items=[{**one, "weekday": None}]) == 422
    assert add(items=[{"title": "X", "repeat": "once", "start": "10:00"}]) == 422
    assert add(items=[{**one, "start": "25:00"}]) == 422
    assert add(items=[one], starts_on="2026-07-01", until="2026-06-01") == 422
    assert client.post(f"{P}/event-finder/documents/nope").status_code == 404
    assert date(2026, 6, 10).weekday() == 2  # the fixed clock is a Wednesday
