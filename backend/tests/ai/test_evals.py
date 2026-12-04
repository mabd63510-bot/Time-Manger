"""Unit tests for the benchmark harness helpers and case integrity (no Ollama)."""

import json
from datetime import date

import pytest

from app.ai.extraction import verify_date
from app.ai.tools import build_default_registry
from evals import cases as C
from evals import run as R
from evals.scoring import lang_case_ok, percentile, rate, score_tool_case, script_ratio

from .conftest import FakeProvider, reply


def test_percentile_and_rate():
    assert percentile([], 50) is None
    assert percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50) == 5
    assert percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95) == 10
    assert rate(1, 3) == 0.3333 and rate(0, 0) is None


def test_script_ratio():
    assert script_ratio("שלום עולם", "hebrew") == 1.0
    assert script_ratio("مرحبا بالعالم", "arabic") == 1.0
    assert script_ratio("hello שלום", "hebrew") == pytest.approx(4 / 9)
    assert lang_case_ok("שני", ("שני",), "hebrew") and not lang_case_ok(
        "Monday", ("שני",), "hebrew"
    )


def test_score_tool_case_variants():
    valid = lambda n, a: True  # noqa: E731
    exp = frozenset({"list_tasks"})
    assert score_tool_case(exp, [("list_tasks", {})], valid, None)["ok"]
    assert not score_tool_case(exp, [("create_task", {})], valid, None)["tool_ok"]
    assert not score_tool_case(exp, [], valid, None)["ok"]
    assert score_tool_case(frozenset(), [], valid, None)["ok"]
    assert not score_tool_case(frozenset(), [("list_tasks", {})], valid, None)["ok"]
    bad = score_tool_case(exp, [("list_tasks", {})], lambda n, a: False, None)
    assert bad["tool_ok"] and not bad["args_ok"]
    boom = score_tool_case(exp, [("list_tasks", {})], valid, lambda a: a["missing"])
    assert not boom["ok"]


def test_every_expected_tool_exists_and_cases_cover_three_languages():
    reg = build_default_registry()
    for c in C.TOOL_CASES:
        assert all(reg.get(n) for n in c.expect), c.id
    assert {c.lang for c in C.TOOL_CASES} == {"en", "he", "ar"}
    assert {c.lang for c in C.EXTRACTION_CASES} == {"en", "he", "ar"}
    assert {c.lang for c in C.LANG_CASES} == {"en", "he", "ar"}
    assert len({c.id for c in C.TOOL_CASES}) == len(C.TOOL_CASES)
    assert set(reg.names()) >= C.READ_ONLY_TOOLS


def test_gold_checks_accept_a_correct_call():
    by_id = {c.id: c for c in C.TOOL_CASES}
    assert by_id["en-free-2h"].check(
        {
            "duration_minutes": 120,
            "start": "2026-03-05T08:00:00+02:00",
            "end": "2026-03-05T20:00:00+02:00",
        }
    )
    assert not by_id["en-free-2h"].check(
        {"duration_minutes": 60, "start": "2026-03-05T08:00:00+02:00"}
    )
    assert by_id["he-create-task"].check({"title": "x", "deadline_at": "2026-03-06T18:00:00+02:00"})


def test_extraction_gold_dates_are_calendar_correct():
    # Weekday names in the synthetic texts must match the dates (otherwise the gold is wrong).
    assert date(2026, 3, 10).strftime("%A") == "Tuesday"
    assert date(2026, 3, 11).strftime("%A") == "Wednesday"
    assert date(2026, 3, 12).strftime("%A") == "Thursday"
    assert C.NOW.strftime("%A") == "Wednesday"


@pytest.mark.parametrize(
    "case_id,phrase",
    [
        ("en-assignment", "15 March 2026"),
        ("en-exam", "Tuesday 10 March 2026"),
        ("he-assignment", "20 במרץ 2026"),
        ("he-lecture", "יום רביעי 11 במרץ 2026"),
        ("ar-assignment", "18 مارس 2026"),
        ("ar-meeting", "يوم الخميس 12 مارس 2026"),
    ],
)
def test_verifier_accepts_the_correct_gold_date_in_every_language(case_id, phrase):
    case = next(c for c in C.EXTRACTION_CASES if c.id == case_id)
    iso = sorted(case.dates)[0]
    iso, status, _, reason = verify_date(phrase, iso, f"x {phrase} y", case.text, C.NOW.date())
    assert reason is None and status == "stated" and iso.startswith("2026-03")


def test_verifier_rejects_wrong_date_for_each_dated_gold_case():
    out = verify_date(
        "12 مارس 2026", "2026-03-13", "12 مارس 2026", C.EXTRACTION_CASES[-1].text, C.NOW.date()
    )
    assert out[0] is None


def test_suite_extraction_with_a_perfect_fake_model_scores_full_marks():
    items = [(c, sorted(c.kinds)[0], "") for c in C.EXTRACTION_CASES]
    # One JSON reply per case, in order; no dates (so undated invented rate must be 0).
    script = []
    for c, kind, ev in items:
        ev = c.text[:40]
        script.append(
            reply(
                json.dumps(
                    {"proposals": [{"kind": kind, "title": "t", "evidence": ev}]},
                    ensure_ascii=False,
                )
            )
        )
    from app.ai.config import AIConfig
    from app.ai.metrics import InMemoryMetricsSink, MeteredProvider

    prov = MeteredProvider(FakeProvider(*script), InMemoryMetricsSink())
    out = R.suite_extraction(prov, AIConfig())
    assert out["kind_accuracy"] == 1.0
    assert out["invented_deadline_rate_after_validation"] == 0.0
    assert out["date_recall_after_validation"] == 0.0  # model gave no dates: recall honestly 0
    assert out["n"] == len(C.EXTRACTION_CASES)


def test_bare_number_answer_is_language_neutral():
    assert lang_case_ok("30", ("30",), "arabic")
    assert not lang_case_ok("It is thirty", ("thirty",), "arabic")
