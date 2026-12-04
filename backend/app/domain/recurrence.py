"""RRULE handling in the user's time zone (pure).

Recurrence is computed on local wall-clock time and converted to UTC, so a 09:00 event stays at
09:00 local across DST changes. Per-occurrence exceptions (EXDATE, modified instances) are out of
scope for this phase.
"""

import re
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.rrule import rrulestr

from app.domain.errors import InvalidRecurrence

MAX_RULE_LENGTH = 500
MAX_OCCURRENCES = 1000
_FORBIDDEN_FREQ = ("SECONDLY", "MINUTELY", "HOURLY")
_ALLOWED_PARTS = {
    "FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH",
    "BYSETPOS", "BYWEEKNO", "BYYEARDAY", "WKST",
}  # fmt: skip
_UNTIL_RE = re.compile(r"UNTIL=(\d{8})(?:T(\d{6})(Z?))?", re.IGNORECASE)


def get_zone(name: str) -> ZoneInfo:
    if not re.fullmatch(r"[A-Za-z0-9_+\-/]{1,64}", name):
        raise InvalidRecurrence(f"Invalid time zone: {name!r}")
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, OSError) as exc:
        raise InvalidRecurrence(f"Unknown time zone: {name!r}") from exc


def _normalize(rule: str) -> str:
    text = rule.strip()
    if len(text) > MAX_RULE_LENGTH:
        raise InvalidRecurrence("Recurrence rule is too long.")
    if text.upper().startswith("RRULE:"):
        text = text[6:]
    if "\n" in text or "\r" in text or ":" in text:
        raise InvalidRecurrence("Only a single RRULE (no DTSTART/EXDATE lines) is supported.")
    parts = [p for p in text.split(";") if p]
    if not parts:
        raise InvalidRecurrence("Empty recurrence rule.")
    for p in parts:
        key = p.split("=", 1)[0].upper()
        if "=" not in p or key not in _ALLOWED_PARTS:
            raise InvalidRecurrence(f"Unsupported recurrence part: {key!r}")
    return ";".join(parts)


def _localize_until(text: str, zone: ZoneInfo) -> str:
    """Rewrite UNTIL to naive local time so it can be used with a naive DTSTART."""

    def repl(m: re.Match[str]) -> str:
        date_part, time_part, z = m.group(1), m.group(2), m.group(3)
        if time_part is None:
            return f"UNTIL={date_part}T235959"
        dt = datetime.strptime(date_part + time_part, "%Y%m%d%H%M%S")  # noqa: DTZ007
        if z:
            dt = dt.replace(tzinfo=UTC).astimezone(zone).replace(tzinfo=None)
        return "UNTIL=" + dt.strftime("%Y%m%dT%H%M%S")

    return _UNTIL_RE.sub(repl, text)


def _build(rule: str, dtstart_local: datetime, zone: ZoneInfo) -> Any:
    text = _normalize(rule)
    freq = re.search(r"FREQ=(\w+)", text, re.IGNORECASE)
    if not freq:
        raise InvalidRecurrence("Recurrence rule needs FREQ.")
    if freq.group(1).upper() in _FORBIDDEN_FREQ:
        raise InvalidRecurrence("Recurrence more frequent than daily is not supported.")
    try:
        return rrulestr(_localize_until(text, zone), dtstart=dtstart_local)
    except (ValueError, TypeError, KeyError) as exc:
        raise InvalidRecurrence(f"Invalid recurrence rule: {exc}") from exc


def validate_rrule(rule: str, *, allow_count: bool = True) -> str:
    """Validate by parsing; returns the normalized rule text."""
    _build(rule, datetime(2026, 1, 1, 9, 0), ZoneInfo("UTC"))  # noqa: DTZ001
    text = _normalize(rule)
    if not allow_count and re.search(r"(^|;)COUNT=", text, re.IGNORECASE):
        raise InvalidRecurrence("COUNT is not supported for recurring tasks; use UNTIL.")
    return text


def _to_utc(local_naive: datetime, zone: ZoneInfo) -> datetime:
    return local_naive.replace(tzinfo=zone).astimezone(UTC)


def expand_occurrences(
    rule: str,
    start_at: datetime,
    end_at: datetime,
    zone_name: str,
    range_start: datetime,
    range_end: datetime,
) -> list[tuple[datetime, datetime]]:
    """Occurrences ``(start, end)`` in UTC overlapping ``[range_start, range_end)``."""
    zone = get_zone(zone_name)
    duration = end_at - start_at
    dtstart_local = start_at.astimezone(zone).replace(tzinfo=None)
    rr = _build(rule, dtstart_local, zone)
    # Pad the window by a day to absorb offset changes, then filter exactly in UTC.
    lo = (range_start - duration).astimezone(zone).replace(tzinfo=None) - timedelta(days=1)
    hi = range_end.astimezone(zone).replace(tzinfo=None) + timedelta(days=1)
    out: list[tuple[datetime, datetime]] = []
    for occ in rr.between(lo, hi, inc=True):
        s = _to_utc(occ, zone)
        e = s + duration
        if s < range_end and e > range_start:
            out.append((s, e))
            if len(out) >= MAX_OCCURRENCES:
                break
    return out


def next_occurrence_after(
    rule: str, anchor: datetime, zone_name: str, after: datetime
) -> datetime | None:
    """First occurrence strictly after ``after`` for a series anchored at ``anchor`` (UTC)."""
    zone = get_zone(zone_name)
    rr = _build(rule, anchor.astimezone(zone).replace(tzinfo=None), zone)
    floor = max(after, anchor)
    cursor = floor.astimezone(zone).replace(tzinfo=None) - timedelta(days=1)
    for occ in rr.xafter(cursor, count=1000, inc=False):
        s = _to_utc(occ, zone)
        if s > floor:
            return s
    return None
