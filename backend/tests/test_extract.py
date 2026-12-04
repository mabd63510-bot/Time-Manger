from datetime import date

import pytest

from app.ingestion.extract import extract_task_proposals, find_dates


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("Submit report by 2026-06-30", {date(2026, 6, 30)}),
        ("Hand in 30.06.2026 please", {date(2026, 6, 30)}),
        ("Exam on 5 June 2026", {date(2026, 6, 5)}),
        ("Exam on 5th Jun 2026.", {date(2026, 6, 5)}),
        ("Due June 5, 2026", {date(2026, 6, 5)}),
        ("Due Sept. 9 2026", {date(2026, 9, 9)}),
        ("מועד 2026-07-01 בבוקר", {date(2026, 7, 1)}),
        ("2026-02-30 is not a date", set()),
        ("31.04.2026 neither", set()),
        ("6/30/2026 is ambiguous and not accepted", set()),
        ("the year 2026 alone", set()),
        ("version 1.2.3 and 12.2026", set()),
        ("IP 10.20.2026.5 no", set()),
        ("year 1850-01-01 too old", set()),
        ("between 2026-06-01 and 2026-06-03", {date(2026, 6, 1), date(2026, 6, 3)}),
    ],
)
def test_strict_date_parser(line, expected):
    assert find_dates(line) == expected


def test_one_proposal_per_line_with_exactly_one_date():
    text = "\n".join(
        [
            "Read chapter 3 by 2026-06-30",
            "no date here",
            "range 2026-06-01 to 2026-06-03",  # two dates: ambiguous, no proposal
            "   Essay   draft due 5 July 2026   ",
            "",
        ]
    )
    got = extract_task_proposals(text)
    assert [(p.title, p.due.isoformat(), p.line) for p in got] == [
        ("Read chapter 3 by 2026-06-30", "2026-06-30", 1),
        ("Essay draft due 5 July 2026", "2026-07-05", 4),
    ]


def test_limits_on_line_length_and_count():
    assert extract_task_proposals("x" * 600 + " 2026-06-30") == []
    many = "\n".join(f"task {i} 2026-06-30" for i in range(200))
    assert len(extract_task_proposals(many)) == 50
    assert len(extract_task_proposals("a 2026-06-30 " + "b" * 400)[0].title) <= 200
