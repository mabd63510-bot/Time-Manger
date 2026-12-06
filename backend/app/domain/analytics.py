"""Pure, deterministic helpers for the analytics summary (no I/O, no AI).

All day and hour boundaries are *local* (the user's IANA zone), computed with ``zoneinfo`` so a
day with a daylight-saving change really is 23 or 25 hours long.
"""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

WEEKDAY_INDEX = {"monday": 0, "sunday": 6, "saturday": 5}  # ``date.weekday()`` numbering
ACCURATE_BAND = 0.1  # within 10 % of the estimate counts as accurate


def local_midnight(day: date, zone: ZoneInfo) -> datetime:
    """Start of ``day`` in ``zone``, as an aware UTC datetime."""
    return datetime.combine(day, time.min, tzinfo=zone).astimezone(UTC)


def window(
    day: date, rng: str, week_start: str, zone: ZoneInfo
) -> tuple[date, int, datetime, datetime]:
    """(first local day, number of days, start UTC, end UTC) of the day, week, month or quarter."""
    if rng == "day":
        first, days = day, 1
    elif rng in ("month", "quarter"):
        # calendar month of ``day``; a quarter is that month and the two before it
        back = 2 if rng == "quarter" else 0
        index = day.year * 12 + day.month - 1 - back
        first = date(index // 12, index % 12 + 1, 1)
        last = index + back + 1
        days = (date(last // 12, last % 12 + 1, 1) - first).days
    else:
        offset = (day.weekday() - WEEKDAY_INDEX.get(week_start, 0)) % 7
        first, days = day - timedelta(days=offset), 7
    return (
        first,
        days,
        local_midnight(first, zone),
        local_midnight(first + timedelta(days=days), zone),
    )


def minutes_by_local_hour(
    spans: list[tuple[datetime, datetime]],
    zone: ZoneInfo,
    lo: datetime,
    hi: datetime,
) -> list[int]:
    """Minutes of ``spans`` (clipped to ``[lo, hi)``) in each local hour of the day (0-23).

    The repeated hour of a fall-back day collects both passes; the skipped hour of a spring-forward
    day gets nothing. Splitting is done in UTC at local hour boundaries, so it is exact.
    """
    seconds = [0] * 24
    for start, end in spans:
        cursor, stop = max(start, lo), min(end, hi)
        while cursor < stop:
            local = cursor.astimezone(zone)
            into_hour = local.minute * 60 + local.second
            boundary = cursor + timedelta(seconds=3600 - into_hour, microseconds=-local.microsecond)
            nxt = min(boundary, stop)
            seconds[local.hour] += int((nxt - cursor).total_seconds())
            cursor = nxt
    return [round(s / 60) for s in seconds]


def top_hours(minutes: list[int], n: int = 3) -> list[int]:
    """The ``n`` busiest hours (ties: earlier hour first); hours with no time are left out."""
    ranked = sorted((h for h in range(24) if minutes[h] > 0), key=lambda h: (-minutes[h], h))
    return ranked[:n]


def streaks(days: set[date], last_day: date) -> tuple[int, int]:
    """(current, longest) run of consecutive days in ``days`` up to ``last_day`` (inclusive)."""
    usable = {d for d in days if d <= last_day}
    current = 0
    d = last_day
    while d in usable:
        current += 1
        d -= timedelta(days=1)
    longest = run = 0
    prev: date | None = None
    for d in sorted(usable):
        run = run + 1 if prev is not None and d - prev == timedelta(days=1) else 1
        longest = max(longest, run)
        prev = d
    return current, longest


def accuracy(estimated: int, actual: int) -> tuple[float | None, str]:
    """(actual / estimated, verdict). ``under_estimated``: it took longer than planned."""
    if estimated <= 0:
        return None, "unknown"
    ratio = actual / estimated
    if ratio > 1 + ACCURATE_BAND:
        verdict = "under_estimated"
    elif ratio < 1 - ACCURATE_BAND:
        verdict = "over_estimated"
    else:
        verdict = "accurate"
    return round(ratio, 2), verdict
