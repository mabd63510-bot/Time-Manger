"""RRULE handling in the user's time zone (pure).

Recurrence is computed on local wall-clock time and converted to UTC, so a 09:00 event stays at
09:00 local across DST changes. Per-occurrence exceptions (EXDATE, modified instances) are out of
scope for this phase.

Hardening: rules are parsed with an allow-list of parts, UNTIL is clamped to 2200-01-01, COUNT is
capped, rules that never produce an occurrence within 10 years of DTSTART are rejected (checked on a
copy shifted by whole 400-year Gregorian cycles near year 9999 so dateutil can never spin for long),
and expansion stops at the end of the requested window or at a scan cap.
"""

import re
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.rrule import rrulestr

from app.domain.errors import InvalidRecurrence

MAX_RULE_LENGTH = 500
MAX_OCCURRENCES = 1000
MAX_COUNT = 10_000
SCAN_CAP = 100_000
EXISTENCE_YEARS = 10
UNTIL_MAX = datetime(2200, 1, 1)  # noqa: DTZ001 - naive local wall clock by design
_FORBIDDEN_FREQ = ("SECONDLY", "MINUTELY", "HOURLY")
_ALLOWED_PARTS = {
    "FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH",
    "BYSETPOS", "BYWEEKNO", "BYYEARDAY", "WKST",
}  # fmt: skip
_UNTIL_RE = re.compile(r"UNTIL=(\d{8})(?:T(\d{6})(Z?))?", re.IGNORECASE)
_DEFAULT_START = datetime(2026, 1, 1, 9, 0, tzinfo=UTC)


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


def _until_local(m: re.Match[str], zone: ZoneInfo) -> datetime:
    date_part, time_part, z = m.group(1), m.group(2), m.group(3)
    dt = datetime.strptime(date_part + (time_part or "235959"), "%Y%m%d%H%M%S")  # noqa: DTZ007
    if dt > UNTIL_MAX + timedelta(days=2):
        return UNTIL_MAX  # clamp before time-zone conversion can overflow
    if z:
        dt = dt.replace(tzinfo=UTC).astimezone(zone).replace(tzinfo=None)
    return min(dt, UNTIL_MAX)


def _localize_until(text: str, zone: ZoneInfo) -> str:
    """Rewrite UNTIL to naive local time (clamped to 2200) for use with a naive DTSTART."""
    return _UNTIL_RE.sub(lambda m: "UNTIL=" + _until_local(m, zone).strftime("%Y%m%dT%H%M%S"), text)


def _until_of(text: str, zone: ZoneInfo) -> datetime | None:
    m = _UNTIL_RE.search(text)
    return _until_local(m, zone) if m else None


def _build(rule: str, dtstart_local: datetime, zone: ZoneInfo) -> tuple[Any, str]:
    text = _normalize(rule)
    freq = re.search(r"FREQ=(\w+)", text, re.IGNORECASE)
    if not freq:
        raise InvalidRecurrence("Recurrence rule needs FREQ.")
    if freq.group(1).upper() in _FORBIDDEN_FREQ:
        raise InvalidRecurrence("Recurrence more frequent than daily is not supported.")
    try:
        localized = _localize_until(text, zone)
        return rrulestr(localized, dtstart=dtstart_local), localized
    except (ValueError, TypeError, KeyError, OverflowError) as exc:
        raise InvalidRecurrence(f"Invalid recurrence rule: {exc}") from exc


def _to_local(dt: datetime, zone: ZoneInfo) -> datetime:
    try:
        return dt.astimezone(zone).replace(tzinfo=None)
    except (OverflowError, ValueError) as exc:
        raise InvalidRecurrence("Date out of supported range.") from exc


def _to_utc(local_naive: datetime, zone: ZoneInfo) -> datetime:
    try:
        return local_naive.replace(tzinfo=zone).astimezone(UTC)
    except (OverflowError, ValueError) as exc:
        raise InvalidRecurrence("Date out of supported range.") from exc


def _assert_has_occurrence(text: str, dtstart_local: datetime, zone: ZoneInfo) -> None:
    """Reject rules without an occurrence within 10 years of DTSTART, with bounded work."""
    bare = re.sub(r"(^|;)(INTERVAL|COUNT|UNTIL)=[^;]*", "", text, flags=re.IGNORECASE)
    bare = bare.lstrip(";")
    try:
        shift = 400 * ((9980 - dtstart_local.year) // 400)
        shifted = dtstart_local.replace(year=dtstart_local.year + shift)
        first = next(iter(rrulestr(bare, dtstart=shifted)), None)
    except (ValueError, TypeError, KeyError, OverflowError) as exc:
        raise InvalidRecurrence(f"Invalid recurrence rule: {exc}") from exc
    if first is None or first > shifted + timedelta(days=366 * EXISTENCE_YEARS):
        raise InvalidRecurrence(
            f"The rule produces no occurrence within {EXISTENCE_YEARS} years of its start."
        )


def validate_rrule(
    rule: str,
    *,
    allow_count: bool = True,
    zone_name: str = "UTC",
    dtstart: datetime | None = None,
    check_occurrence: bool = True,
) -> str:
    """Validate by parsing in the item's zone; returns the normalized rule text."""
    zone = get_zone(zone_name)
    start_local = _to_local(dtstart or _DEFAULT_START, zone)
    _, localized = _build(rule, start_local, zone)
    text = _normalize(rule)
    count = re.search(r"(^|;)COUNT=(\d+)", text, re.IGNORECASE)
    if count and not allow_count:
        raise InvalidRecurrence("COUNT is not supported for recurring tasks; use UNTIL.")
    if count and int(count.group(2)) > MAX_COUNT:
        raise InvalidRecurrence(f"COUNT cannot exceed {MAX_COUNT}.")
    until = _until_of(localized, zone)
    if until is not None and until < start_local:
        raise InvalidRecurrence("UNTIL is before the start of the series.")
    if check_occurrence:
        _assert_has_occurrence(text, start_local, zone)
    return text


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
    start_local = _to_local(start_at, zone)
    rr, localized = _build(rule, start_local, zone)
    _assert_has_occurrence(_normalize(rule), start_local, zone)  # cheap for sane rules
    lo = _to_local(range_start - duration, zone) - timedelta(days=1)  # absorb offset changes
    hi = _to_local(range_end, zone) + timedelta(days=1)
    until = _until_of(localized, zone)
    if until is not None and until < lo:
        return []  # never scan past a finished series
    out: list[tuple[datetime, datetime]] = []
    for scanned, occ in enumerate(rr, start=1):
        if occ > hi:
            break
        if scanned > SCAN_CAP:
            raise InvalidRecurrence("Recurrence expands over too long a span.")
        if occ < lo:
            continue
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
    rr, localized = _build(rule, _to_local(anchor, zone), zone)
    floor = max(after, anchor)
    until = _until_of(localized, zone)
    if until is not None and until < _to_local(floor, zone):
        return None
    for scanned, occ in enumerate(rr, start=1):
        if scanned > SCAN_CAP:
            break
        s = _to_utc(occ, zone)
        if s > floor:
            return s
    return None
