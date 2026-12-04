"""Deterministic work-session suggestions (pure; no I/O, no AI).

Given a remaining estimate, a time horizon (never later than the deadline), the busy intervals
(fixed events, flexible events, existing sessions), working hours and the user's preferences, the
engine proposes sessions in free time only. It never moves or overlaps anything, never invents time
and reports exactly how many minutes it could not place and why.

Strategy (greedy, documented so results are predictable):
1. Free ranges = working windows minus busy time padded by the buffer, starts aligned to the grid.
2. With a preferred time of day, free time inside that local window is used first, then the rest;
   each group is filled earliest-first.
3. A free range is cut into sessions of at most ``max_session`` minutes. A session shorter than
   ``min_session`` is only proposed as the final remainder of the estimate. Consecutive sessions of
   one task are separated by the buffer.
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.scheduling.availability import (
    VALID_SLOTS,
    WorkHours,
    ceil_to_grid,
    free_ranges,
    subtract,
    work_windows,
)
from app.scheduling.intervals import Interval

# Local wall-clock windows for the preferred time of day.
TIME_OF_DAY: dict[str, tuple[time, time]] = {
    "morning": (time(5, 0), time(12, 0)),
    "afternoon": (time(12, 0), time(17, 0)),
    "evening": (time(17, 0), time(23, 59, 59)),
}


@dataclass(frozen=True)
class SuggestionParams:
    remaining_minutes: int
    start: datetime
    horizon_end: datetime
    slot_minutes: int = 30
    min_session_minutes: int = 30
    max_session_minutes: int = 120
    buffer_minutes: int = 0
    preferred: str = "any"


@dataclass(frozen=True)
class Proposal:
    start: datetime
    end: datetime

    @property
    def minutes(self) -> int:
        return int((self.end - self.start).total_seconds() // 60)


@dataclass
class Infeasibility:
    requested_minutes: int
    proposed_minutes: int
    shortfall_minutes: int
    available_minutes: int
    longest_block_minutes: int
    reasons: list[str] = field(default_factory=list)


@dataclass
class SuggestionResult:
    proposals: list[Proposal]
    infeasibility: Infeasibility | None = None

    @property
    def complete(self) -> bool:
        return self.infeasibility is None

    @property
    def proposed_minutes(self) -> int:
        return sum(p.minutes for p in self.proposals)


def _whole_minutes(a: datetime, b: datetime) -> int:
    return max(0, int((b - a).total_seconds() // 60))


def _split_by_window(
    a: datetime, b: datetime, window: tuple[time, time], tz: ZoneInfo
) -> tuple[list[tuple[datetime, datetime]], list[tuple[datetime, datetime]]]:
    """Split ``[a, b)`` into (inside the local time-of-day window, outside it)."""
    inside: list[tuple[datetime, datetime]] = []
    day = a.astimezone(tz).date()
    last = b.astimezone(tz).date()
    while day <= last:
        ws = datetime.combine(day, window[0], tzinfo=tz).astimezone(UTC)
        we = datetime.combine(day, window[1], tzinfo=tz).astimezone(UTC)
        s, e = max(a, ws), min(b, we)
        if s < e:
            inside.append((s, e))
        day += timedelta(days=1)
    outside: list[tuple[datetime, datetime]] = []
    cur = a
    for s, e in inside:
        if cur < s:
            outside.append((cur, s))
        cur = e
    if cur < b:
        outside.append((cur, b))
    return inside, outside


def _fill(
    pieces: list[tuple[datetime, datetime]],
    needed: int,
    p: SuggestionParams,
    tz: ZoneInfo,
    out: list[Proposal],
) -> int:
    buffer = timedelta(minutes=p.buffer_minutes)
    for a, b in pieces:
        cursor = a
        while needed > 0:
            avail = _whole_minutes(cursor, b)
            if avail < 1:
                break
            take = min(p.max_session_minutes, avail, needed)
            rest = needed - take
            if 0 < rest < p.min_session_minutes and take - (p.min_session_minutes - rest) >= (
                p.min_session_minutes
            ):
                take -= p.min_session_minutes - rest  # leave a worthwhile final session
            if take < p.min_session_minutes and take < needed:
                break  # this gap is too short to be a useful session
            end = cursor + timedelta(minutes=take)
            out.append(Proposal(cursor, end))
            needed -= take
            cursor = ceil_to_grid(end + buffer, p.slot_minutes, tz)
    return needed


def suggest_sessions(
    params: SuggestionParams, busy: list[Interval], wh: WorkHours, tz: ZoneInfo
) -> SuggestionResult:
    p = params
    if p.slot_minutes not in VALID_SLOTS:
        raise ValueError("slot_minutes must be 15, 30 or 60")
    if p.min_session_minutes < 1 or p.max_session_minutes < p.min_session_minutes:
        raise ValueError("session length bounds are invalid")
    if p.remaining_minutes <= 0:
        return SuggestionResult([])
    if p.horizon_end <= p.start:
        return SuggestionResult(
            [],
            Infeasibility(
                p.remaining_minutes, 0, p.remaining_minutes, 0, 0, ["no_time_before_deadline"]
            ),
        )
    ranges = free_ranges(p.start, p.horizon_end, busy, wh, tz, p.slot_minutes, p.buffer_minutes)
    window = TIME_OF_DAY.get(p.preferred)
    groups: list[list[tuple[datetime, datetime]]]
    if window is None:
        groups = [ranges]
    else:
        inside: list[tuple[datetime, datetime]] = []
        outside: list[tuple[datetime, datetime]] = []
        for a, b in ranges:
            i, o = _split_by_window(a, b, window, tz)
            inside += i
            outside += o
        groups = [inside, sorted(outside)]
    out: list[Proposal] = []
    needed = p.remaining_minutes
    for group in groups:
        if out:  # keep the buffer between sessions placed by an earlier group
            placed = [Interval(x.start, x.end) for x in out]
            group = [
                (ceil_to_grid(a, p.slot_minutes, tz), b)
                for a, b in subtract(group, placed, p.buffer_minutes)
            ]
            group = [(a, b) for a, b in group if a < b]
        needed = _fill(group, needed, p, tz, out)
        if needed == 0:
            break
    out.sort(key=lambda x: x.start)
    if needed == 0:
        return SuggestionResult(out)
    total = sum(_whole_minutes(a, b) for a, b in ranges)
    longest = max((_whole_minutes(a, b) for a, b in ranges), default=0)
    reasons: list[str] = []
    if not work_windows(p.start, p.horizon_end, wh, tz):
        reasons.append("no_work_hours_in_range")
    elif not ranges:
        reasons.append("no_free_time_in_range")
    elif not out:
        reasons.append("free_blocks_shorter_than_min_session")
    else:
        reasons.append("insufficient_free_time")
    return SuggestionResult(
        out,
        Infeasibility(
            requested_minutes=p.remaining_minutes,
            proposed_minutes=p.remaining_minutes - needed,
            shortfall_minutes=needed,
            available_minutes=total,
            longest_block_minutes=longest,
            reasons=reasons,
        ),
    )


__all__ = [
    "TIME_OF_DAY", "Infeasibility", "Proposal", "SuggestionParams", "SuggestionResult",
    "suggest_sessions",
]  # fmt: skip
