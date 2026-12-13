"""Calendar events. Fixed events are never moved by the system."""

from datetime import datetime
from typing import Any

from sqlalchemy import func, select

from app.db.models import CalendarEvent
from app.domain.recurrence import get_zone, validate_rrule
from app.errors import NotFound, ValidationFailed
from app.scheduling.intervals import Interval
from app.services.base import BaseService, snapshot
from app.services.categories import CategoryService
from app.services.links import LinkService
from app.services.reminders import purge_reminders
from app.services.schedule import ScheduleService


class EventService(BaseService):
    def get(self, event_id: str) -> CalendarEvent:
        ev = self.get_scoped(CalendarEvent, event_id)
        if ev is None:
            raise NotFound("Event not found")
        return ev

    def list_events(self, limit: int = 200, offset: int = 0) -> tuple[list[CalendarEvent], int]:
        ws = CalendarEvent.workspace_id == self.ctx.workspace_id
        total = self.s.scalar(select(func.count()).select_from(CalendarEvent).where(ws)) or 0
        rows = self.s.scalars(
            select(CalendarEvent)
            .where(ws)
            .order_by(CalendarEvent.start_at, CalendarEvent.id)
            .limit(limit)
            .offset(offset)
        )
        return list(rows), total

    def occurrences(
        self, start: datetime, end: datetime
    ) -> list[tuple[CalendarEvent, datetime, datetime]]:
        return ScheduleService(self.ctx).event_occurrences(start, end)

    def _check(self, data: dict[str, Any], exclude: str | None, allow: bool) -> bool:
        if data["all_day"] or not data["is_fixed"] or data.get("status") == "canceled":
            return False
        sched = ScheduleService(self.ctx)
        cands = sched.event_candidates(
            data["start_at"], data["end_at"], data["recurrence_rule"], data["timezone"]
        )
        return bool(sched.check(cands, allow_conflict=allow, exclude_event=exclude))

    def create(self, data: dict[str, Any]) -> CalendarEvent:
        data = dict(data)
        CategoryService(self.ctx).link(data)
        values = {
            "title": data["title"],
            "description": data.get("description", ""),
            "start_at": data["start_at"],
            "end_at": data["end_at"],
            "all_day": data.get("all_day", False),
            "location": data.get("location"),
            "recurrence_rule": data.get("recurrence_rule"),
            "is_fixed": data.get("is_fixed", True),
            "category": data.get("category"),
            "category_id": data.get("category_id"),
            "timezone": data.get("timezone") or self.user_zone().key,
            "source_item_id": data.get("source_item_id"),
        }
        get_zone(values["timezone"])
        if values["recurrence_rule"]:
            values["recurrence_rule"] = validate_rrule(
                values["recurrence_rule"],
                zone_name=values["timezone"],
                dtstart=values["start_at"],
            )
        override = self._check(values, None, data.get("allow_conflict", False))
        ev = self.add(CalendarEvent, **values)
        self.s.flush()
        after = snapshot(ev)
        if override:
            after["conflict_override"] = True
        self.record("create", "event", ev.id, None, after)
        self.s.commit()
        return ev

    def update(self, event_id: str, changes: dict[str, Any]) -> CalendarEvent:
        ev = self.get(event_id)
        before = snapshot(ev)
        old_start = ev.start_at
        allow = changes.pop("allow_conflict", False)
        linked_choice = changes.pop("linked_tasks", None)
        if "category" in changes or "category_id" in changes:
            CategoryService(self.ctx).link(changes)
        merged = {
            k: changes.get(k, getattr(ev, k))
            for k in (
                "title",
                "description",
                "start_at",
                "end_at",
                "all_day",
                "location",
                "recurrence_rule",
                "is_fixed",
                "category",
                "category_id",
                "timezone",
                "status",
            )  # fmt: skip
        }
        if merged["end_at"] <= merged["start_at"]:
            raise ValidationFailed("end_at must be after start_at")
        merged["status"] = merged["status"] or "scheduled"
        merged["timezone"] = merged["timezone"] or self.user_zone().key
        get_zone(merged["timezone"])
        if merged["recurrence_rule"]:
            merged["recurrence_rule"] = validate_rrule(
                merged["recurrence_rule"],
                zone_name=merged["timezone"],
                dtstart=merged["start_at"],
            )
        override = self._check(merged, ev.id, allow)
        for k, v in merged.items():
            setattr(ev, k, v)
        ev.updated_at = self.ctx.now
        after = snapshot(ev)
        if override:
            after["conflict_override"] = True
        self.record("update", "event", ev.id, before, after)
        self.s.flush()
        LinkService(self.ctx).after_event_update(ev, old_start, linked_choice)
        self.s.commit()
        return ev

    def delete(self, event_id: str, linked_tasks: str | None = None) -> None:
        """Delete the event; its linked tasks are unlinked (``cancel``: canceled too)."""
        ev = self.get(event_id)
        LinkService(self.ctx).before_event_delete(ev, linked_tasks)
        self.record("delete", "event", ev.id, snapshot(ev), None)
        purge_reminders(self, [("event", ev.id)])
        self.s.delete(ev)
        self.s.commit()
        self.checkpoint()


__all__ = ["EventService", "Interval"]
