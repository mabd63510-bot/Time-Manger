"""Bridges the database and the pure scheduling module (busy intervals, conflict checks)."""

import logging
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select

from app.db.models import CalendarEvent, WorkSession
from app.domain.errors import DomainError
from app.domain.recurrence import expand_occurrences
from app.errors import ScheduleConflict
from app.scheduling.intervals import Interval, find_conflicts
from app.services.base import BaseService

log = logging.getLogger("time_manger")
RECURRING_CHECK_HORIZON = timedelta(days=90)


def conflict_dict(i: Interval) -> dict[str, Any]:
    return {
        "kind": i.kind,
        "id": i.id,
        "title": i.title,
        "start_at": i.start.isoformat().replace("+00:00", "Z"),
        "end_at": i.end.isoformat().replace("+00:00", "Z"),
        "is_fixed": i.is_fixed,
    }


class ScheduleService(BaseService):
    def event_occurrences(
        self,
        start: datetime,
        end: datetime,
        *,
        exclude_event: str | None = None,
        include_canceled: bool = False,
    ) -> list[tuple[CalendarEvent, datetime, datetime]]:
        q = select(CalendarEvent).where(CalendarEvent.workspace_id == self.ctx.workspace_id)
        if not include_canceled:
            q = q.where(CalendarEvent.status != "canceled")
        if exclude_event:
            q = q.where(CalendarEvent.id != exclude_event)
        plain = q.where(
            CalendarEvent.recurrence_rule.is_(None),
            CalendarEvent.start_at < end,
            CalendarEvent.end_at > start,
        )
        recurring = q.where(
            CalendarEvent.recurrence_rule.is_not(None), CalendarEvent.start_at < end
        )
        out: list[tuple[CalendarEvent, datetime, datetime]] = []
        for ev in self.s.scalars(plain):
            out.append((ev, ev.start_at, ev.end_at))
        zone_default = self.user_zone().key
        for ev in self.s.scalars(recurring):
            assert ev.recurrence_rule is not None
            try:
                occurrences = expand_occurrences(
                    ev.recurrence_rule, ev.start_at, ev.end_at, ev.timezone or zone_default,
                    start, end,
                )  # fmt: skip
            except (DomainError, OverflowError, ValueError):
                log.warning("Skipping event %s: its recurrence cannot be expanded", ev.id)
                continue
            out.extend((ev, s, e) for s, e in occurrences)
        out.sort(key=lambda t: (t[1], t[0].id))
        return out

    def sessions_in(
        self, start: datetime, end: datetime, *, exclude_session: str | None = None
    ) -> list[WorkSession]:
        q = select(WorkSession).where(
            WorkSession.workspace_id == self.ctx.workspace_id,
            WorkSession.status != "canceled",
            WorkSession.start_at < end,
            WorkSession.end_at > start,
        )
        if exclude_session:
            q = q.where(WorkSession.id != exclude_session)
        return list(self.s.scalars(q.order_by(WorkSession.start_at)))

    def busy(
        self,
        start: datetime,
        end: datetime,
        *,
        for_conflicts: bool,
        exclude_session: str | None = None,
        exclude_event: str | None = None,
    ) -> list[Interval]:
        """Blocking intervals; all-day events never block, flexible ones only for availability."""
        out: list[Interval] = []
        for ev, s, e in self.event_occurrences(start, end, exclude_event=exclude_event):
            if ev.all_day or (for_conflicts and not ev.is_fixed):
                continue
            out.append(Interval(s, e, "event", ev.id, ev.title, ev.is_fixed))
        for ws in self.sessions_in(start, end, exclude_session=exclude_session):
            out.append(Interval(ws.start_at, ws.end_at, "work_session", ws.id, "", False))
        return out

    def check(
        self,
        candidates: list[Interval],
        *,
        allow_conflict: bool,
        exclude_session: str | None = None,
        exclude_event: str | None = None,
    ) -> list[Interval]:
        """Raise 409 with the conflict list unless the user confirmed (allow_conflict)."""
        if not candidates:
            return []
        lo = min(c.start for c in candidates)
        hi = max(c.end for c in candidates)
        busy = self.busy(
            lo, hi, for_conflicts=True, exclude_session=exclude_session, exclude_event=exclude_event
        )
        conflicts = find_conflicts(candidates, busy)
        if conflicts and not allow_conflict:
            raise ScheduleConflict(
                "The time overlaps existing fixed events or work sessions. "
                "Resend with allow_conflict=true to confirm.",
                details={"conflicts": [conflict_dict(c) for c in conflicts]},
            )
        return conflicts

    def event_candidates(
        self, start: datetime, end: datetime, rule: str | None, zone_name: str | None
    ) -> list[Interval]:
        if not rule:
            return [Interval(start, end, "event")]
        occ = expand_occurrences(
            rule, start, end, zone_name or self.user_zone().key,
            start, start + RECURRING_CHECK_HORIZON,
        )  # fmt: skip
        return [Interval(s, e, "event") for s, e in occ]
