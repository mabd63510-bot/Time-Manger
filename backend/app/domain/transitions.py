"""Explicit state machines for tasks and work sessions (pure, no I/O).

Task ``missed`` is system-derived only: users can never request it, and a work session
becoming missed never touches the task (R-051).
"""

from datetime import datetime

from app.domain.enums import SessionStatus, TaskStatus
from app.domain.errors import InvalidTransition

T = TaskStatus
S = SessionStatus

# User-requested transitions. ``missed`` is never a valid target here.
TASK_TRANSITIONS: dict[TaskStatus, frozenset[TaskStatus]] = {
    T.PENDING: frozenset({T.IN_PROGRESS, T.COMPLETED, T.CANCELED}),
    T.IN_PROGRESS: frozenset({T.PENDING, T.COMPLETED, T.CANCELED}),
    T.COMPLETED: frozenset({T.PENDING}),  # reopen
    T.CANCELED: frozenset({T.PENDING}),  # restore
    T.MISSED: frozenset({T.COMPLETED, T.CANCELED, T.PENDING}),  # pending needs a future deadline
}

# Transitions only the system may perform (deadline passed without completion).
SYSTEM_TASK_TRANSITIONS: dict[TaskStatus, frozenset[TaskStatus]] = {
    T.PENDING: frozenset({T.MISSED}),
    T.IN_PROGRESS: frozenset({T.MISSED}),
}

SESSION_TRANSITIONS: dict[SessionStatus, frozenset[SessionStatus]] = {
    S.PLANNED: frozenset({S.IN_PROGRESS, S.COMPLETED, S.CANCELED}),
    S.IN_PROGRESS: frozenset({S.PLANNED, S.COMPLETED, S.CANCELED}),
    S.COMPLETED: frozenset({S.PLANNED}),
    S.CANCELED: frozenset({S.PLANNED}),
    S.MISSED: frozenset({S.COMPLETED, S.CANCELED, S.PLANNED}),  # planned needs a future end
}

_OPEN_TASK = (T.PENDING, T.IN_PROGRESS)
_OPEN_SESSION = (S.PLANNED, S.IN_PROGRESS)


def check_task_transition(
    current: TaskStatus, target: TaskStatus, *, deadline_at: datetime | None, now: datetime
) -> None:
    if target == T.MISSED:
        raise InvalidTransition(
            "'missed' is derived by the system when a deadline passes; it cannot be set.",
            details={"from": current, "to": target},
        )
    allowed = TASK_TRANSITIONS[current]
    if target not in allowed:
        raise InvalidTransition(
            f"Cannot change a {current} task to {target}.",
            details={"from": current, "to": target, "allowed": sorted(allowed)},
        )
    if current == T.MISSED and target == T.PENDING and (deadline_at is None or deadline_at <= now):
        raise InvalidTransition(
            "A missed task can only return to pending after its deadline is moved to the future.",
            details={"from": current, "to": target, "reason": "deadline_not_in_future"},
        )


def check_session_transition(
    current: SessionStatus, target: SessionStatus, *, end_at: datetime, now: datetime
) -> None:
    allowed = SESSION_TRANSITIONS[current]
    if target not in allowed:
        raise InvalidTransition(
            f"Cannot change a {current} work session to {target}.",
            details={"from": current, "to": target, "allowed": sorted(allowed)},
        )
    if current == S.MISSED and target == S.PLANNED and end_at <= now:
        raise InvalidTransition(
            "A missed work session can only be planned again after moving it to the future.",
            details={"from": current, "to": target, "reason": "end_not_in_future"},
        )


def is_task_overdue(status: TaskStatus, deadline_at: datetime | None, now: datetime) -> bool:
    """True when the system must mark the task missed (deadline passed, still open)."""
    return status in _OPEN_TASK and deadline_at is not None and deadline_at < now


def is_session_overdue(status: SessionStatus, end_at: datetime, now: datetime) -> bool:
    """True when a session must become missed. Never affects the parent task."""
    return status in _OPEN_SESSION and end_at < now
