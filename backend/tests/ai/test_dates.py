"""Deterministic relative-date resolver (en/he/ar) and its use to check model dates."""

from datetime import date, timedelta

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.ai.dates import reconcile, resolve_date

WED = date(2026, 3, 4)  # a Wednesday


@pytest.mark.parametrize(
    ("phrase", "expected"),
    [
        ("today", WED),
        ("tomorrow", date(2026, 3, 5)),
        ("day after tomorrow", date(2026, 3, 6)),
        ("by Friday", date(2026, 3, 6)),  # the next upcoming Friday, not the one after
        ("due Friday", date(2026, 3, 6)),
        ("on Monday", date(2026, 3, 9)),
        ("Friday next week", date(2026, 3, 13)),
        ("30/6", date(2026, 6, 30)),
        ("30.06.2026", date(2026, 6, 30)),
        ("30 June", date(2026, 6, 30)),
        ("June 30, 2027", date(2027, 6, 30)),
        ("2026-06-30", date(2026, 6, 30)),
        ("in 3 days", date(2026, 3, 7)),
        ("in 2 weeks", date(2026, 3, 18)),
        ("היום", WED),
        ("מחר", date(2026, 3, 5)),
        ("מחרתיים", date(2026, 3, 6)),
        ("עד יום שישי", date(2026, 3, 6)),
        ("ביום ראשון", date(2026, 3, 8)),
        ("30 ביוני", date(2026, 6, 30)),
        ("בעוד 3 ימים", date(2026, 3, 7)),
        ("اليوم", WED),
        ("غدا", date(2026, 3, 5)),
        ("بحلول الجمعة", date(2026, 3, 6)),
        ("يوم الجمعة", date(2026, 3, 6)),
        ("٣٠ يونيو", date(2026, 6, 30)),
        ("بعد 3 ايام", date(2026, 3, 7)),
    ],
)
def test_phrases_resolve_from_the_reference_day(phrase, expected):
    res = resolve_date(phrase, WED)
    assert res is not None and res.date == expected and not res.ambiguous


def test_by_weekday_on_that_weekday_is_today_but_bare_weekday_is_next_week():
    fri = date(2026, 3, 6)
    assert resolve_date("by Friday", fri).date == fri
    assert resolve_date("on Friday", fri).date == fri + timedelta(days=7)


def test_year_is_inferred_as_next_occurrence():
    assert resolve_date("30/6", date(2026, 12, 5)).date == date(2027, 6, 30)
    assert resolve_date("30/6", date(2026, 12, 5)).inferred_year is True


def test_ambiguous_phrases_are_flagged_not_guessed():
    assert resolve_date("5/6", WED).ambiguous  # 5 June or 6 May
    nxt = resolve_date("next Friday", WED)
    assert nxt.ambiguous and nxt.date == date(2026, 3, 6)
    week = resolve_date("next week", WED)
    assert week.ambiguous and week.span_end == week.date + timedelta(days=6)
    assert resolve_date("שבוע הבא", WED).ambiguous and resolve_date("الاسبوع القادم", WED).ambiguous


@pytest.mark.parametrize("phrase", ["", "after the meeting", "31/2", "13/13", "whenever", "אחר כך"])
def test_unresolvable_text_returns_none(phrase):
    assert resolve_date(phrase, WED) is None


def test_time_of_day_is_kept_when_written():
    assert resolve_date("tomorrow at 14:30", WED).time.isoformat() == "14:30:00"
    assert resolve_date("9am tomorrow", WED).time.isoformat() == "09:00:00"
    assert resolve_date("tomorrow", WED).time is None


def test_reconcile_corrects_the_hebrew_by_friday_mistake_from_the_benchmark():
    # evals/RESULTS.md: the model resolved "by Friday" to the Friday of the following week
    verdict, res = reconcile("עד יום שישי", date(2026, 3, 13), WED)
    assert verdict == "corrected" and res.date == date(2026, 3, 6)
    assert reconcile("by Friday", date(2026, 3, 6), WED)[0] == "confirmed"
    assert reconcile("next week", date(2026, 3, 9), WED)[0] == "ambiguous"
    assert reconcile("sometime", date(2026, 3, 9), WED)[0] == "unresolved"


days = st.dates(min_value=date(2000, 1, 1), max_value=date(2100, 12, 31))
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


@given(today=days, idx=st.integers(0, 6), by=st.booleans())
def test_property_weekday_is_the_next_upcoming_one(today, idx, by):
    res = resolve_date(f"{'by ' if by else 'on '}{WEEKDAYS[idx]}", today)
    assert res is not None and res.date.weekday() == idx
    delta = (res.date - today).days
    assert 0 <= delta <= 7
    if not by:
        assert delta >= 1  # "on Friday" is never today
    if by:
        assert delta <= 6


@given(today=days, n=st.integers(0, 400))
def test_property_offsets_and_relative_words(today, n):
    assert resolve_date("tomorrow", today).date == today + timedelta(days=1)
    assert resolve_date("מחר", today).date == today + timedelta(days=1)
    assert resolve_date("غدا", today).date == today + timedelta(days=1)
    assert resolve_date(f"in {n} days", today).date == today + timedelta(days=n)


@given(today=days, d=st.dates(min_value=date(2001, 1, 1), max_value=date(2099, 12, 31)))
def test_property_numeric_dates_roundtrip_and_never_precede_today(today, d):
    full = resolve_date(f"{d.day}/{d.month}/{d.year}", today)
    assert full is not None and full.date == d
    short = resolve_date(f"{d.day}/{d.month}", today)
    if short is not None:  # 29/2 may not exist in the chosen window
        assert short.date >= today and (short.date.month, short.date.day) == (d.month, d.day)
        assert (short.date - today).days <= 366 * 4


@given(today=days, text=st.text(max_size=60))
@settings(max_examples=300)
def test_property_never_raises_and_results_are_real_dates(today, text):
    res = resolve_date(text, today)
    assert res is None or isinstance(res.date, date)


@given(text=st.text(alphabet="abcdefg xyz.,-", max_size=40))
def test_property_text_without_date_words_resolves_to_nothing(text):
    assert resolve_date(text, WED) is None
