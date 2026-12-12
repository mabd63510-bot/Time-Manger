"""Find events in a document or pasted text, then add the ones the user picks.

Nothing is created while finding. The deterministic finder (``app.ingestion.event_finder``) runs
first; only when it finds nothing, and the AI is on, the local model looks for calendar events
(its answers are verified against the text by ``extract_proposals``). Adding is a separate call
with the user's own, possibly edited, choices.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Literal

from sqlalchemy import select

from app.ai.config import AIConfig
from app.ai.dates import normalize
from app.ai.extraction import SourceMeta, extract_proposals
from app.ai.providers import AIProvider
from app.db.models import CalendarEvent
from app.errors import ValidationFailed
from app.ingestion.event_finder import WEEKDAY_CODES, FoundEvent, find_events
from app.services.base import BaseService
from app.services.documents import DocumentService
from app.services.events import EventService
from app.services.inbox_ai import chunk_text

AI_MAX_CHUNKS = 3
MAX_TEXT = 200_000
AiStatus = Literal["not_needed", "used", "off", "busy", "error"]


@dataclass
class FinderResult:
    events: list[dict[str, Any]] = field(default_factory=list)
    ai: AiStatus = "not_needed"
    source_item_id: str | None = None


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def is_prose(text: str) -> bool:
    """Mostly sentences rather than table rows (fewer than a third of the lines are tabbed)."""
    lines = [ln for ln in text.splitlines() if ln.strip() and not ln.startswith("# ")]
    return bool(lines) and sum("\t" in ln for ln in lines) * 3 < len(lines)


def _same_title(a: str, b: str) -> bool:
    x, y = normalize(a), normalize(b)
    return x == y or (min(len(x), len(y)) >= 3 and (x in y or y in x))


def merge_events(code: list[FoundEvent], ai: list[FoundEvent]) -> list[FoundEvent]:
    """The code's events plus the AI's that are not the same event again (the code's version
    wins: it is read straight from the text)."""

    def same_day(c: FoundEvent, ev: FoundEvent) -> bool:
        if c.on_date is not None:
            return c.on_date == ev.on_date
        # A weekly event from the code and one dated occurrence of it from the AI.
        return ev.on_date is not None and ev.on_date.weekday() == c.weekday

    out = list(code)
    for ev in ai:
        dup = any(
            same_day(c, ev) and (c.start == ev.start or _same_title(c.title, ev.title)) for c in out
        )
        if not dup:
            out.append(ev)
    return out


class EventFinderService(BaseService):
    # ---- find ----------------------------------------------------------------------------
    def find_in_text(
        self,
        text: str,
        *,
        provider: AIProvider | None = None,
        config: AIConfig | None = None,
        lock: threading.Lock | None = None,
        source_item_id: str | None = None,
    ) -> FinderResult:
        text = text[:MAX_TEXT]
        found = find_events(text)
        out = FinderResult(source_item_id=source_item_id)
        # Tables are read fully by code. Prose (a PDF, an email, Word paragraphs) can state an
        # event in a sentence the line reader cannot see, so the AI reads it too when it is on.
        if text.strip() and (not found or is_prose(text)):
            ai_found, out.ai = self._ai_events(text, provider, config, lock)
            found = merge_events(found, ai_found)
        existing = self._existing_keys()
        out.events = [self._view(i, ev, existing) for i, ev in enumerate(found)]
        return out

    def find_in_document(self, document_id: str, **kw: Any) -> FinderResult:
        doc = DocumentService(self.ctx).get(document_id)
        return self.find_in_text(doc.extracted_text, source_item_id=doc.source_item_id, **kw)

    def _ai_events(
        self,
        text: str,
        provider: AIProvider | None,
        config: AIConfig | None,
        lock: threading.Lock | None,
    ) -> tuple[list[FoundEvent], AiStatus]:
        if provider is None or config is None or provider.name == "none":
            return [], "off"
        if lock is not None and not lock.acquire(blocking=False):
            return [], "busy"
        try:
            today = self.ctx.now.astimezone(self.user_zone()).date()
            found: list[FoundEvent] = []
            for chunk in chunk_text(text)[:AI_MAX_CHUNKS]:
                res = extract_proposals(
                    provider,
                    chunk,
                    SourceMeta(source_type="pasted_text"),
                    model=config.extraction_model,
                    reference_date=today,
                )
                if res.status == "ai_off":
                    return [], "off"
                if res.status != "ok":
                    return found, "error" if not found else "used"
                for p in res.proposals:
                    ev = self._from_proposal(p.title, p.start_at, p.end_at, p.evidence)
                    if ev is not None:
                        found.append(ev)
            return found, "used"
        finally:
            if lock is not None:
                lock.release()

    @staticmethod
    def _from_proposal(
        title: str, start_at: str | None, end_at: str | None, evidence: str
    ) -> FoundEvent | None:
        """A verified AI calendar proposal as a one-time event (local date and times)."""
        if not start_at:
            return None
        try:
            start = datetime.fromisoformat(start_at)
        except ValueError:
            return None
        has_time = "T" in start_at
        end_t: time | None = None
        if end_at and "T" in end_at:
            try:
                end_t = datetime.fromisoformat(end_at).time().replace(second=0, microsecond=0)
            except ValueError:
                end_t = None
        start_t = start.time().replace(second=0, microsecond=0) if has_time else None
        if start_t is not None and (end_t is None or end_t <= start_t):
            mins = min(start_t.hour * 60 + start_t.minute + 60, 23 * 60 + 59)
            end_t = time(mins // 60, mins % 60)
        return FoundEvent(title[:120], None, start.date(), start_t, end_t, evidence[:300], "text")

    # ---- "already in your calendar" --------------------------------------------------------
    def _existing_keys(self) -> set[tuple[str, str]]:
        """(title, slot) pairs of existing events, slot ``W:MO@10:00`` or ``D:2027-01-12@10:00``."""
        zone = self.user_zone()
        keys: set[tuple[str, str]] = set()
        rows = self.s.scalars(
            select(CalendarEvent).where(CalendarEvent.workspace_id == self.ctx.workspace_id)
        )
        for ev in rows:
            local = _aware(ev.start_at).astimezone(zone)
            clock = "" if ev.all_day else local.strftime("%H:%M")
            title = ev.title.strip().casefold()
            rule = (ev.recurrence_rule or "").upper()
            if "FREQ=WEEKLY" in rule:
                days = next((p[6:] for p in rule.split(";") if p.startswith("BYDAY=")), "")
                for code in days.split(",") if days else [WEEKDAY_CODES[local.weekday()]]:
                    keys.add((title, f"W:{code}@{clock}"))
            else:
                keys.add((title, f"D:{local.date().isoformat()}@{clock}"))
        return keys

    @staticmethod
    def _slot(ev: FoundEvent) -> str:
        clock = ev.start.strftime("%H:%M") if ev.start else ""
        if ev.on_date is not None:
            return f"D:{ev.on_date.isoformat()}@{clock}"
        return f"W:{ev.weekday_code}@{clock}"

    def _view(self, index: int, ev: FoundEvent, existing: set[tuple[str, str]]) -> dict[str, Any]:
        return {
            "id": index,
            "title": ev.title,
            "repeat": ev.repeat,
            "weekday": ev.weekday_code,
            "date": ev.on_date,
            "start": ev.start.strftime("%H:%M") if ev.start else None,
            "end": ev.end.strftime("%H:%M") if ev.end else None,
            "evidence": ev.evidence,
            "source": ev.source,
            "count": ev.count,
            "exists": (ev.title.strip().casefold(), self._slot(ev)) in existing,
        }

    # ---- add -------------------------------------------------------------------------------
    def add(
        self,
        items: list[dict[str, Any]],
        *,
        starts_on: date | None = None,
        until: date | None = None,
        source_item_id: str | None = None,
    ) -> list[str]:
        """Create the chosen events. Weekly ones start on the first matching day on or after
        ``starts_on`` (default today) and repeat until ``until`` (inclusive) when given."""
        zone = self.user_zone()
        today = self.ctx.now.astimezone(zone).date()
        first_day = starts_on or today
        if until is not None and until < first_day:
            raise ValidationFailed("The repeat end date is before the start date.")
        svc = EventService(self.ctx)
        created: list[str] = []
        for item in items:
            title = str(item["title"]).strip()
            if not title:
                continue
            if item["repeat"] == "weekly":
                wd = WEEKDAY_CODES.index(item["weekday"])
                day = first_day + timedelta(days=(wd - first_day.weekday()) % 7)
                if until is not None and day > until:
                    continue
            else:
                day = item["date"]
            start_s, end_s = item.get("start"), item.get("end")
            if start_s:
                start = datetime.combine(day, time.fromisoformat(start_s), tzinfo=zone)
                end = (
                    datetime.combine(day, time.fromisoformat(end_s), tzinfo=zone) if end_s else None
                )
                if end is None or end <= start:
                    end = start + timedelta(hours=1)
                all_day = False
            else:
                start = datetime.combine(day, time(0, 0), tzinfo=zone)
                end = start + timedelta(days=1)
                all_day = True
            rule = None
            if item["repeat"] == "weekly":
                rule = f"FREQ=WEEKLY;BYDAY={item['weekday']}"
                if until is not None:
                    last = datetime.combine(until, time(23, 59), tzinfo=zone).astimezone(UTC)
                    rule += f";UNTIL={last.strftime('%Y%m%dT%H%M%SZ')}"
            ev = svc.create(
                {
                    "title": title[:200],
                    "description": "",
                    "start_at": start.astimezone(UTC),
                    "end_at": end.astimezone(UTC),
                    "all_day": all_day,
                    "location": (item.get("location") or None),
                    "recurrence_rule": rule,
                    "is_fixed": True,
                    "timezone": zone.key,
                    "source_item_id": source_item_id,
                    "allow_conflict": True,  # a timetable is the truth; overlaps are allowed
                }
            )
            created.append(ev.id)
        return created
