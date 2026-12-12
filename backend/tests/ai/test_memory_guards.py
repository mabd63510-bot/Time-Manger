"""ASTA QA 2026-12-12 with the real model: memory fixes and local times in tool results.

Found by the end-to-end ASTA run: a bank-card PIN and "today it is raining" were saved as
memories; "sister's name is Noa" and "... is Maya" were both kept; the calendar was read out
in UTC ("13:00 UTC" for a 15:00 local event)."""

import json
import sqlite3
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest

from app.ai.memory import SqliteMemoryStore
from app.ai.tools import (
    InMemoryPendingStore,
    MemoryRefused,
    ToolExecutor,
    ToolOutcome,
    build_default_registry,
    check_memory_text,
    localize_times,
    memory_subject,
)
from app.ai.types import ToolCall

from .conftest import FakeServices


def executor():
    services = FakeServices()
    services.memory = SqliteMemoryStore(sqlite3.connect(":memory:", check_same_thread=False))
    return ToolExecutor(build_default_registry(), services, InMemoryPendingStore()), services


def remember(ex, text, tainted=False):
    return ex.run(ToolCall("remember", {"text": text}), tainted=tainted)


def texts(s):
    return sorted(m.text for m in s.memory.list(limit=100))


@pytest.mark.parametrize(
    "text",
    [
        "My bank card PIN is 4321.",
        "The user's password is hunter2",
        "My card number is 4580 1234 5678 9012",
        "My CVV is 123",
        "The wifi passcode is abcd",
        "הסיסמה שלי היא 1234",
        "كلمة المرور هي 1234",
    ],
)
def test_secrets_are_never_saved(text):
    ex, s = executor()
    out = remember(ex, text)
    assert out.status == "error" and out.error_code == "memory_sensitive"
    assert "never kept" in out.error_message
    assert texts(s) == []


@pytest.mark.parametrize(
    "text", ["Today it is raining.", "Right now I am tired", "היום יורד גשם", "الآن أنا متعب"]
)
def test_short_lived_facts_are_not_saved(text):
    ex, s = executor()
    out = remember(ex, text)
    assert out.status == "error" and out.error_code == "memory_not_lasting"
    assert texts(s) == []


@pytest.mark.parametrize(
    "text",
    [
        "I prefer to study in the mornings.",
        "I am allergic to peanuts.",
        "My pinky finger hurts when I type.",  # "pin" inside a word is fine
        "I go to the spinning class every Monday.",
        "My phone number is 050-1234567",  # 10 digits: not a card number
        "I study every day after work.",  # "every day" is lasting; "today" is not
    ],
)
def test_ordinary_facts_are_still_saved(text):
    ex, s = executor()
    assert remember(ex, text).status == "executed"
    assert texts(s) == [text]


def test_a_newer_fact_about_the_same_thing_replaces_the_older_one():
    ex, s = executor()
    remember(ex, "My sister's name is Dana.")
    remember(ex, "I am allergic to peanuts.")
    out = remember(ex, "The user's sister's name is Maya.")
    assert out.status == "executed" and out.result["status"] == "replaced"
    assert out.result["previous_text"] == "My sister's name is Dana."
    assert texts(s) == ["I am allergic to peanuts.", "The user's sister's name is Maya."]
    # the same fact again is not stored twice
    again = remember(ex, "The user's sister's name is Maya.")
    assert again.result["status"] == "already_known"
    assert len(texts(s)) == 2


def test_descriptions_of_a_person_are_not_treated_as_one_fact():
    ex, s = executor()
    for t in [
        "The user is a student.",
        "The user is allergic to cats.",
        "My sister is a doctor.",
        "My sister is 25.",
    ]:
        remember(ex, t)
    assert len(texts(s)) == 4


def test_imported_content_never_replaces_the_users_memory():
    ex, s = executor()
    remember(ex, "My sister's name is Dana.")
    out = remember(ex, "My sister's name is Eve.", tainted=True)
    # a tainted turn cannot even write without confirmation, and never overwrites
    assert out.status == "pending_confirmation"
    assert texts(s) == ["My sister's name is Dana."]


@pytest.mark.parametrize(
    ("text", "subject"),
    [
        ("My sister's name is Dana.", "sister's name"),
        ("The user's gym room number is 42.", "gym room number"),
        ("Favorite food is pizza", "favorite food"),
        ("My birthday is 3 May", "birthday"),
        ("The user is a student.", None),
        ("My sister is a doctor", None),
        ("I am allergic to peanuts.", None),
    ],
)
def test_memory_subject(text, subject):
    assert memory_subject(text) == subject


def test_check_memory_text_raises_with_a_code():
    with pytest.raises(MemoryRefused) as e:
        check_memory_text("my password is x")
    assert e.value.code == "memory_sensitive"


# ---- times in tool results are local --------------------------------------------------------
def test_tool_results_reach_the_model_in_the_user_time_zone():
    out = ToolOutcome(
        "executed",
        "list_calendar",
        result={
            "items": [
                {
                    "title": "Dentist",
                    "start_at": "2026-12-13T13:00:00Z",
                    "end_at": datetime(2026, 12, 13, 14, tzinfo=UTC),
                },
                {"title": "Not a time", "note": "2026-12-13", "code": "13:00Z"},
            ]
        },
    )
    body = json.loads(out.for_model(timezone="Asia/Jerusalem"))
    item = body["result"]["items"][0]
    assert item["start_at"] == "2026-12-13T15:00:00+02:00"
    assert item["end_at"] == "2026-12-13T16:00:00+02:00"
    assert body["result"]["items"][1] == {
        "title": "Not a time",
        "note": "2026-12-13",
        "code": "13:00Z",
    }
    # without a zone (or an unknown one) nothing changes
    assert json.loads(out.for_model())["result"]["items"][0]["start_at"] == "2026-12-13T13:00:00Z"
    assert (
        json.loads(out.for_model(timezone="Mars/Olympus"))["result"]["items"][0]["start_at"]
        == "2026-12-13T13:00:00Z"
    )


def test_localize_times_keeps_non_utc_and_naive_values():
    z = ZoneInfo("Asia/Jerusalem")
    assert localize_times("2026-12-13T15:00:00+02:00", z) == "2026-12-13T15:00:00+02:00"
    assert localize_times(datetime(2026, 12, 13, 13), z) == datetime(2026, 12, 13, 13)
    assert localize_times({"a": ["2026-07-01T09:30:00.5Z"]}, z) == {
        "a": ["2026-07-01T12:30:00.500000+03:00"]
    }


# ---- forget: by words, with the exact text on the confirmation card ------------------------
def test_forget_by_words_shows_the_memory_and_deletes_only_it_after_confirmation():
    ex, s = executor()
    remember(ex, "I am allergic to peanuts.")
    remember(ex, "My sister's name is Dana.")
    out = ex.run(ToolCall("forget_memory", {"about": "peanuts"}), tainted=False)
    assert out.status == "pending_confirmation"
    assert "I am allergic to peanuts." in out.pending.summary
    assert len(texts(s)) == 2  # nothing deleted before the user confirms
    done = ex.confirm(out.pending.id)
    assert done.status == "executed" and done.result == {
        "deleted": True,
        "text": "I am allergic to peanuts.",
    }
    assert texts(s) == ["My sister's name is Dana."]


def test_forget_with_an_invented_id_falls_back_to_matching_words():
    ex, s = executor()
    remember(ex, "My favourite study place is the Sourasky library.")
    out = ex.run(ToolCall("forget_memory", {"memory_id": "Sourasky library"}), tainted=False)
    assert "Sourasky" in out.pending.summary
    assert ex.confirm(out.pending.id).result["deleted"] is True
    assert texts(s) == []


def test_forget_with_nothing_matching_says_so_and_deletes_nothing():
    ex, s = executor()
    remember(ex, "I prefer mornings.")
    out = ex.run(ToolCall("forget_memory", {"about": "zebra"}), tainted=False)
    assert "no matching memory" in out.pending.summary
    done = ex.confirm(out.pending.id)
    assert done.status == "error" and done.error_code == "not_found"
    assert texts(s) == ["I prefer mornings."]


def test_forget_needs_an_id_or_words():
    ex, _ = executor()
    out = ex.run(ToolCall("forget_memory", {}), tainted=False)
    assert out.status == "error" and out.error_code == "invalid_arguments"


def test_memory_adapter_offers_list_and_update_to_the_tools():
    from app.asta.adapter import MemoryAdapter

    store = SqliteMemoryStore(sqlite3.connect(":memory:", check_same_thread=False))
    a = MemoryAdapter(store)
    item = a.add(kind="preference", text="My sister's name is Dana.", source=None, origin="user")
    assert [m.text for m in a.list(limit=10)] == ["My sister's name is Dana."]
    assert a.update(item.id, text="My sister's name is Maya.").text == "My sister's name is Maya."


# ---- inbox: the quick reader's line and ASTA's short title are one proposal -----------------
@pytest.mark.parametrize(
    ("a", "b", "same"),
    [
        (
            "Finish user survey report",
            "We need to finish the user survey report before 2031-03-10.",
            True,
        ),
        ("Send budget spreadsheet", "Omer will send the budget spreadsheet by 2031-03-04.", True),
        ("Send budget spreadsheets", "send the budget spreadsheet", True),
        ("Send budget spreadsheet", "Send the survey report", False),
        ("Call mom", "Call dentist", False),
    ],
)
def test_inbox_titles_that_mean_the_same_item(a, b, same):
    from app.services.inbox_ai import _similar

    assert _similar(a, b) is same
