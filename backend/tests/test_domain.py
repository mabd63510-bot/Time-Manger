from datetime import UTC, datetime

import pytest

from app.domain.enums import SessionStatus, TaskStatus
from app.domain.errors import InvalidRecurrence, InvalidTransition
from app.domain.recurrence import expand_occurrences, next_occurrence_after, validate_rrule
from app.domain.transitions import (
    SESSION_TRANSITIONS,
    TASK_TRANSITIONS,
    check_session_transition,
    check_task_transition,
    is_session_overdue,
    is_task_overdue,
)

NOW = datetime(2026, 6, 10, 12, tzinfo=UTC)
FUTURE = datetime(2026, 7, 1, tzinfo=UTC)
PAST = datetime(2026, 6, 1, tzinfo=UTC)


@pytest.mark.parametrize("cur", list(TaskStatus))
@pytest.mark.parametrize("to", list(TaskStatus))
def test_task_transition_table_is_exhaustive(cur, to):
    deadline = FUTURE  # makes missed -> pending legal
    allowed = to in TASK_TRANSITIONS[cur] and to != TaskStatus.MISSED
    if allowed:
        check_task_transition(cur, to, deadline_at=deadline, now=NOW)
    else:
        with pytest.raises(InvalidTransition):
            check_task_transition(cur, to, deadline_at=deadline, now=NOW)


def test_missed_to_pending_requires_future_deadline():
    for dl in (None, PAST, NOW):
        with pytest.raises(InvalidTransition):
            check_task_transition(TaskStatus.MISSED, TaskStatus.PENDING, deadline_at=dl, now=NOW)
    check_task_transition(TaskStatus.MISSED, TaskStatus.PENDING, deadline_at=FUTURE, now=NOW)


def test_user_can_never_set_missed():
    for cur in TaskStatus:
        assert TaskStatus.MISSED not in TASK_TRANSITIONS[cur]


@pytest.mark.parametrize("cur", list(SessionStatus))
@pytest.mark.parametrize("to", list(SessionStatus))
def test_session_transition_table(cur, to):
    if to in SESSION_TRANSITIONS[cur]:
        check_session_transition(cur, to, end_at=FUTURE, now=NOW)
    else:
        with pytest.raises(InvalidTransition):
            check_session_transition(cur, to, end_at=FUTURE, now=NOW)


def test_overdue_predicates():
    assert is_task_overdue(TaskStatus.PENDING, PAST, NOW)
    assert is_task_overdue(TaskStatus.IN_PROGRESS, PAST, NOW)
    assert not is_task_overdue(TaskStatus.COMPLETED, PAST, NOW)
    assert not is_task_overdue(TaskStatus.CANCELED, PAST, NOW)
    assert not is_task_overdue(TaskStatus.PENDING, None, NOW)
    assert not is_task_overdue(TaskStatus.PENDING, FUTURE, NOW)
    assert is_session_overdue(SessionStatus.PLANNED, PAST, NOW)
    assert not is_session_overdue(SessionStatus.COMPLETED, PAST, NOW)


def test_rrule_validation():
    assert validate_rrule("RRULE:FREQ=WEEKLY;BYDAY=MO,WE") == "FREQ=WEEKLY;BYDAY=MO,WE"
    for bad in (
        "",
        "FREQ=SECONDLY",
        "FREQ=DAILY;X=1",
        "FREQ=FOO",
        "DTSTART:20260101\nRRULE:FREQ=DAILY",
    ):
        with pytest.raises(InvalidRecurrence):
            validate_rrule(bad)
    with pytest.raises(InvalidRecurrence):
        validate_rrule("FREQ=DAILY;COUNT=2", allow_count=False)


def test_until_and_expansion_in_jerusalem():
    s = datetime(2026, 3, 25, 7, 0, tzinfo=UTC)  # 09:00 IST
    occ = expand_occurrences(
        "FREQ=DAILY;UNTIL=20260328T235959Z", s, s.replace(hour=8), "Asia/Jerusalem",
        datetime(2026, 3, 24, tzinfo=UTC), datetime(2026, 4, 30, tzinfo=UTC),
    )  # fmt: skip
    assert [o[0].isoformat() for o in occ] == [
        "2026-03-25T07:00:00+00:00", "2026-03-26T07:00:00+00:00",
        "2026-03-27T06:00:00+00:00", "2026-03-28T06:00:00+00:00",
    ]  # fmt: skip


def test_next_occurrence_skips_past():
    anchor = datetime(2026, 6, 1, 6, tzinfo=UTC)
    nxt = next_occurrence_after("FREQ=DAILY", anchor, "Asia/Jerusalem", NOW)
    assert nxt == datetime(2026, 6, 11, 6, tzinfo=UTC)
