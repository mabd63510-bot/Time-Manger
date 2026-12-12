"""Event finder with the AI on: prose (a PDF, an email) is read by the model as well as the code."""

import json

from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import auth_headers
from tests.samples import make_pdf

from .conftest import FakeProvider, reply

P = "/api/v1"
OCTET = {"Content-Type": "application/octet-stream"}


def client_with(settings, clock, *proposals) -> tuple[TestClient, FakeProvider]:
    prov = FakeProvider(*(reply(json.dumps({"proposals": list(p)})) for p in proposals))
    app = create_app(settings, clock, ai_provider=prov)
    return TestClient(app, base_url="http://127.0.0.1:8000", headers=auth_headers(app)), prov


def event(evidence: str, date_text: str, start: str, end: str | None = None, title: str = "Review"):
    return {
        "kind": "calendar_event",
        "title": title,
        "evidence": evidence,
        "date_text": date_text,
        "date_iso": start,
        "end_iso": end,
        "confidence": 0.9,
    }


def test_ai_adds_the_event_a_sentence_states_and_skips_what_the_code_found(settings, clock):
    text = (
        "Notes from the call.\n"
        "Monday 18:00 gym\n"
        "We agreed to hold the design review tomorrow at 10:00 in room 4.\n"
    )
    c, prov = client_with(
        settings,
        clock,
        [
            event(
                "hold the design review tomorrow at 10:00 in room 4",
                "tomorrow at 10:00",
                "2026-06-11T10:00",
                title="Design review",
            ),
            # The model also reports next Monday's gym once: the code already has it weekly.
            event("Monday 18:00 gym", "Monday 18:00", "2026-06-15T18:00", title="Gym"),
        ],
    )
    with c:
        r = c.post(f"{P}/event-finder/text", json={"text": text})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ai"] == "used"
    got = [(e["title"], e["repeat"], e["weekday"], e["date"], e["start"]) for e in body["events"]]
    assert got == [
        ("gym", "weekly", "MO", None, "18:00"),
        ("Design review", "once", None, "2026-06-11", "10:00"),
    ]
    assert len(prov.requests) == 1  # one chunk, one model call


def test_a_pdf_with_an_event_in_its_text(settings, clock):
    pdf = make_pdf(["Department newsletter", "Guest lecture on 2026-07-05 at 14:00-15:30, Hall 2"])
    c, prov = client_with(settings, clock, [])  # the model finds nothing more
    with c:
        up = c.post(
            f"{P}/imports/files", params={"filename": "news.pdf"}, content=pdf, headers=OCTET
        )
        assert up.status_code == 201, up.text
        doc = up.json()["result"]["documents"][0]
        r = c.post(f"{P}/event-finder/documents/{doc}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ai"] == "used"  # a PDF is prose: the model read it too
    (ev,) = body["events"]
    assert (ev["title"], ev["date"], ev["start"], ev["end"]) == (
        "Guest lecture Hall 2",
        "2026-07-05",
        "14:00",
        "15:30",
    )


def test_a_timetable_is_not_sent_to_the_model(settings, clock):
    c, prov = client_with(settings, clock)  # any model call would exhaust the script
    with c:
        r = c.post(
            f"{P}/event-finder/text",
            json={"text": "\tSunday\tMonday\n08:00-10:00\tMath\tArt\n10:00-12:00\tMath\t\n"},
        )
    assert r.status_code == 200 and r.json()["ai"] == "not_needed"
    assert prov.requests == []
