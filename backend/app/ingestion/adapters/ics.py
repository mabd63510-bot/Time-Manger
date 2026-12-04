"""iCalendar (.ics) import: events with TZID, RRULE and UID-based dedupe (icalendar library).

Events become calendar events directly (they are structured data, not free text to interpret).
Unsupported parts are skipped or reduced and reported as warning codes, never guessed:
RECURRENCE-ID overrides and cancelled events are skipped, EXDATE is ignored, rules the app cannot
expand are dropped (the first occurrence is kept), non-IANA time zones keep their instants but use
the user's zone for recurrence.
"""

import logging
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from icalendar import Calendar

from app.domain.errors import DomainError
from app.domain.recurrence import get_zone, validate_rrule
from app.ingestion.base import (
    ImportedEvent,
    ImportedItem,
    ImportMeta,
    IngestError,
    clean_label,
    clean_text,
    sha256_hex,
)

log = logging.getLogger("time_manger")
MIN_DT = datetime(1970, 1, 2, tzinfo=UTC)
MAX_DT = datetime(2199, 12, 31, tzinfo=UTC)
DEFAULT_TIMED_MINUTES = 60  # used when a timed event has neither DTEND nor DURATION


def _text(value: Any, limit: int) -> str:
    return clean_text(str(value), limit)[0].strip() if value is not None else ""


def _zone_name(dt: datetime) -> str | None:
    key = getattr(dt.tzinfo, "key", None)
    if key:
        try:
            get_zone(key)
        except DomainError:
            return None
        return str(key)
    return "UTC" if dt.utcoffset() == timedelta(0) and dt.tzinfo is UTC else None


class IcsAdapter:
    kind = "ics"
    display_name = "iCalendar file"
    capabilities = frozenset({"events", "binary"})
    extensions = (".ics",)

    def parse(self, data: bytes | str, meta: ImportMeta) -> list[ImportedItem]:
        lim = meta.limits
        try:
            cal = Calendar.from_ical(data)
        except Exception as exc:  # noqa: BLE001 - parser errors vary
            log.warning("ICS parse failed: %s", type(exc).__name__)
            raise IngestError("parse_failed", "The calendar file could not be read.") from exc
        user_zone = get_zone(meta.user_zone)
        items: list[ImportedItem] = []
        for n, comp in enumerate(cal.walk("VEVENT")):
            if n % 50 == 0:
                lim.check_time()
            if len(items) >= lim.max_events:
                items.append(self._marker("item_limit_reached"))
                break
            try:
                items.append(self._event(comp, user_zone))
            except _Skip as skip:
                items.append(self._marker(skip.code))
            except Exception as exc:  # noqa: BLE001 - one bad event must not sink the file
                log.warning("ICS event skipped: %s", type(exc).__name__)
                items.append(self._marker("event_unreadable"))
        return items

    @staticmethod
    def _marker(code: str) -> ImportedItem:
        """A placeholder that only carries a warning code (no data)."""
        return ImportedItem(kind="skipped", title="", warnings=(code,))

    def _event(self, comp: Any, user_zone: ZoneInfo) -> ImportedItem:
        if comp.get("RECURRENCE-ID") is not None:
            raise _Skip("recurrence_override_skipped")
        if str(comp.get("STATUS", "")).upper() == "CANCELLED":
            raise _Skip("cancelled_event_skipped")
        if comp.get("DTSTART") is None:
            raise _Skip("event_without_start")
        warnings: list[str] = []
        start_raw = comp.get("DTSTART").dt
        all_day = not isinstance(start_raw, datetime)
        zone_name: str | None
        if all_day:
            assert isinstance(start_raw, date)
            start = datetime.combine(start_raw, time.min, tzinfo=user_zone)
            end_raw = comp.get("DTEND").dt if comp.get("DTEND") is not None else None
            if end_raw is None and comp.get("DURATION") is not None:
                end_raw = start_raw + comp.get("DURATION").dt
            end = (
                datetime.combine(end_raw, time.min, tzinfo=user_zone)
                if isinstance(end_raw, date) and not isinstance(end_raw, datetime)
                else start + timedelta(days=1)
            )
            if end <= start:
                end = start + timedelta(days=1)
            zone_name = user_zone.key
        else:
            assert isinstance(start_raw, datetime)
            start = start_raw if start_raw.tzinfo else start_raw.replace(tzinfo=user_zone)
            zone_name = _zone_name(start) if start_raw.tzinfo else user_zone.key
            if zone_name is None:
                warnings.append("timezone_unrecognized")
                zone_name = user_zone.key
            end_raw = comp.get("DTEND").dt if comp.get("DTEND") is not None else None
            if isinstance(end_raw, datetime):
                end = end_raw if end_raw.tzinfo else end_raw.replace(tzinfo=user_zone)
            elif comp.get("DURATION") is not None:
                end = start + comp.get("DURATION").dt
            else:
                end = start + timedelta(minutes=DEFAULT_TIMED_MINUTES)
                warnings.append("end_defaulted")
        start, end = start.astimezone(UTC), end.astimezone(UTC)
        if not (MIN_DT <= start < end <= MAX_DT) or end - start > timedelta(days=366):
            raise _Skip("invalid_time_range")
        rule: str | None = None
        raw_rule = comp.get("RRULE")
        if isinstance(raw_rule, list):
            warnings.append("multiple_rrules_first_used")
            raw_rule = raw_rule[0]
        if raw_rule is not None:
            try:
                rule = validate_rrule(
                    raw_rule.to_ical().decode(), zone_name=zone_name, dtstart=start
                )
            except (DomainError, ValueError, OverflowError):
                warnings.append("recurrence_unsupported")
        if comp.get("EXDATE") is not None:
            warnings.append("exdate_ignored")
        uid = _text(comp.get("UID"), 500) or None
        title = _text(comp.get("SUMMARY"), 200) or "Untitled event"
        location = _text(comp.get("LOCATION"), 300) or None
        event = ImportedEvent(
            title=title, start_at=start, end_at=end, all_day=all_day, location=location,
            description=_text(comp.get("DESCRIPTION"), 10_000), recurrence_rule=rule,
            timezone=zone_name,
        )  # fmt: skip
        return ImportedItem(
            kind="event", title=clean_label(title), external_id=uid,
            content_hash=sha256_hex(comp.to_ical()), event=event, warnings=tuple(warnings),
        )  # fmt: skip


class _Skip(Exception):  # noqa: N818
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code
