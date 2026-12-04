"""Deterministic availability: work hours minus busy time, on a 15/30/60 minute grid."""

import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.scheduling.intervals import Interval

VALID_SLOTS = (15, 30, 60)


@dataclass(frozen=True)
class WorkHours:
    start: time
    end: time
    days: frozenset[int] = frozenset({1, 2, 3, 4, 5})  # ISO weekdays, Monday=1


@dataclass(frozen=True)
class Slot:
    start: datetime
    end: datetime


@dataclass
class ImpossibleReport:
    requested_minutes: int
    available_minutes: int
    longest_block_minutes: int
    shortfall_minutes: int
    reasons: list[str] = field(default_factory=list)


def work_windows(
    range_start: datetime, range_end: datetime, wh: WorkHours, tz: ZoneInfo
) -> list[tuple[datetime, datetime]]:
    out: list[tuple[datetime, datetime]] = []
    day = range_start.astimezone(tz).date() - timedelta(days=1)
    last = range_end.astimezone(tz).date() + timedelta(days=1)
    while day <= last:
        if day.isoweekday() in wh.days:
            s = datetime.combine(day, wh.start, tzinfo=tz).astimezone(UTC)
            e = datetime.combine(day, wh.end, tzinfo=tz).astimezone(UTC)
            s, e = max(s, range_start), min(e, range_end)
            if s < e:
                out.append((s, e))
        day += timedelta(days=1)
    return out


def subtract(
    windows: Iterable[tuple[datetime, datetime]], busy: Sequence[Interval], buffer_minutes: int = 0
) -> list[tuple[datetime, datetime]]:
    pad = timedelta(minutes=buffer_minutes)
    blocks = sorted((b.start - pad, b.end + pad) for b in busy)
    free: list[tuple[datetime, datetime]] = []
    for ws, we in windows:
        cur = ws
        for bs, be in blocks:
            if be <= cur:
                continue
            if bs >= we:
                break
            if bs > cur:
                free.append((cur, bs))
            cur = max(cur, be)
            if cur >= we:
                break
        if cur < we:
            free.append((cur, we))
    return free


def ceil_to_grid(dt: datetime, slot_minutes: int, tz: ZoneInfo) -> datetime:
    """Round up to the next local-clock multiple of ``slot_minutes`` (exact UTC arithmetic)."""
    local = dt.astimezone(tz)
    secs = local.hour * 3600 + local.minute * 60 + local.second + local.microsecond / 1e6
    step = slot_minutes * 60
    aligned = math.ceil(secs / step) * step
    return dt + timedelta(seconds=aligned - secs)


def free_ranges(
    range_start: datetime,
    range_end: datetime,
    busy: Sequence[Interval],
    wh: WorkHours,
    tz: ZoneInfo,
    slot_minutes: int,
    buffer_minutes: int = 0,
) -> list[tuple[datetime, datetime]]:
    """Free ranges whose starts are grid-aligned (ends are free-time boundaries)."""
    out = []
    for s, e in subtract(work_windows(range_start, range_end, wh, tz), busy, buffer_minutes):
        a = ceil_to_grid(s, slot_minutes, tz)
        if a < e:
            out.append((a, e))
    return out


def free_slots(
    range_start: datetime,
    range_end: datetime,
    busy: Sequence[Interval],
    wh: WorkHours,
    tz: ZoneInfo,
    slot_minutes: int,
    buffer_minutes: int = 0,
) -> list[Slot]:
    if slot_minutes not in VALID_SLOTS:
        raise ValueError("slot_minutes must be 15, 30 or 60")
    step = timedelta(minutes=slot_minutes)
    slots: list[Slot] = []
    for s, e in free_ranges(range_start, range_end, busy, wh, tz, slot_minutes, buffer_minutes):
        cur = s
        while cur + step <= e:
            slots.append(Slot(cur, cur + step))
            cur += step
    return slots


def find_slots(
    range_start: datetime,
    range_end: datetime,
    busy: Sequence[Interval],
    wh: WorkHours,
    tz: ZoneInfo,
    slot_minutes: int,
    duration_minutes: int,
    buffer_minutes: int = 0,
    limit: int = 50,
) -> list[Slot] | ImpossibleReport:
    """Candidate start times for ``duration_minutes`` or a structured impossible report."""
    if slot_minutes not in VALID_SLOTS:
        raise ValueError("slot_minutes must be 15, 30 or 60")
    dur = timedelta(minutes=duration_minutes)
    step = timedelta(minutes=slot_minutes)
    ranges = free_ranges(range_start, range_end, busy, wh, tz, slot_minutes, buffer_minutes)
    out: list[Slot] = []
    longest = timedelta(0)
    total = timedelta(0)
    for s, e in ranges:
        longest = max(longest, e - s)
        total += e - s
        cur = s
        while cur + dur <= e and len(out) < limit:
            out.append(Slot(cur, cur + dur))
            cur += step
    if out:
        return out
    reasons: list[str] = []
    if not work_windows(range_start, range_end, wh, tz):
        reasons.append("no_work_hours_in_range")
    elif not ranges:
        reasons.append("no_free_time_in_range")
    elif total < dur:
        reasons.append("insufficient_total_free_time")
    else:
        reasons.append("no_contiguous_block_long_enough")
    longest_m = int(longest.total_seconds() // 60)
    return ImpossibleReport(
        requested_minutes=duration_minutes,
        available_minutes=int(total.total_seconds() // 60),
        longest_block_minutes=longest_m,
        shortfall_minutes=max(0, duration_minutes - longest_m),
        reasons=reasons,
    )
