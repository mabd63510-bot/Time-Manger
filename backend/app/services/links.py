"""Tasks linked to the calendar event they get you ready for (the event's "Get ready" checklist).

A task links to at most one event (``tasks.event_id``); an event can have many tasks. For a
repeating event the task names one occurrence by its start (``event_occurrence_start``); an
older link without one counts for the series' first occurrence. When the event moves, is
canceled or is deleted, the caller says what happens to its open tasks: move their deadlines
along, keep them, unlink them, or cancel them.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select

from app.db.models import CalendarEvent, Reminder, Task
from app.domain.enums import ReminderStatus, TaskStatus
from app.errors import NotFound, ValidationFailed
from app.services.base import BaseService, snapshot
from app.services.reminders import purge_reminders
from app.services.schedule import ScheduleService

LINK_REMINDER = "linked_event"
OPEN = (TaskStatus.PENDING, TaskStatus.IN_PROGRESS, TaskStatus.MISSED)
GUESS_DAYS = 21
_STOP = {
    "the", "and", "for", "with", "from", "about", "this", "that", "your", "our", "into", "before",
    "after", "את", "של", "על", "עם", "לפני", "אחרי", "في", "من", "على", "مع",
}  # fmt: skip


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"\w+", text.lower()) if len(w) >= 3 and w not in _STOP}


def matches(task: Task, ev: CalendarEvent, start: datetime) -> bool:
    """Is ``task`` linked to the occurrence of ``ev`` that starts at ``start``?"""
    if task.event_id != ev.id:
        return False
    if not ev.recurrence_rule:
        return True
    if task.event_occurrence_start is None:
        return start == ev.start_at
    return task.event_occurrence_start == start


class LinkService(BaseService):
    # ---- lookups -------------------------------------------------------------------------
    def event(self, event_id: str) -> CalendarEvent:
        ev = self.get_scoped(CalendarEvent, event_id)
        if ev is None:
            raise NotFound("Event not found")
        return ev

    def resolve(
        self, event_id: str, occurrence: datetime | None
    ) -> tuple[CalendarEvent, datetime | None, datetime, datetime]:
        """(event, stored occurrence start, occurrence start, occurrence end) for a new link."""
        ev = self.event(event_id)
        if not ev.recurrence_rule:
            return ev, None, ev.start_at, ev.end_at
        if occurrence is None:
            raise ValidationFailed(
                "This event repeats: say which occurrence the task is for (event_occurrence_start)."
            )
        window = ScheduleService(self.ctx).event_occurrences(
            occurrence - timedelta(minutes=1), occurrence + timedelta(minutes=1),
            include_canceled=True,
        )  # fmt: skip
        for e, s, end in window:
            if e.id == ev.id and s == occurrence:
                return ev, occurrence, s, end
        raise ValidationFailed("event_occurrence_start is not an occurrence of this event.")

    def occurrence(self, task: Task, ev: CalendarEvent) -> tuple[datetime, datetime]:
        if ev.recurrence_rule and task.event_occurrence_start is not None:
            start = task.event_occurrence_start
            return start, start + (ev.end_at - ev.start_at)
        return ev.start_at, ev.end_at

    def grouped(self) -> dict[str, list[Task]]:
        """All linked tasks of the workspace by event id."""
        out: dict[str, list[Task]] = {}
        for t in self.s.scalars(
            select(Task).where(
                Task.workspace_id == self.ctx.workspace_id, Task.event_id.is_not(None)
            )
        ):
            assert t.event_id is not None
            out.setdefault(t.event_id, []).append(t)
        return out

    @staticmethod
    def counts(tasks: list[Task], ev: CalendarEvent, start: datetime) -> tuple[int, int]:
        """(linked tasks, of which done) for one occurrence; canceled tasks do not count."""
        linked = [t for t in tasks if matches(t, ev, start) and t.status != TaskStatus.CANCELED]
        return len(linked), sum(t.status == TaskStatus.COMPLETED for t in linked)

    def annotate(self, tasks: list[Task]) -> list[Task]:
        """Attach ``event`` (a summary of the linked occurrence) and ``event_reminder_minutes``."""
        ids = {t.event_id for t in tasks if t.event_id}
        events = (
            {
                e.id: e
                for e in self.s.scalars(select(CalendarEvent).where(CalendarEvent.id.in_(ids)))
            }
            if ids
            else {}
        )
        linked_ids = [t.id for t in tasks if t.event_id]
        minutes: dict[str, int | None] = {}
        if linked_ids:
            for rem in self.s.scalars(
                select(Reminder)
                .where(
                    Reminder.workspace_id == self.ctx.workspace_id,
                    Reminder.target_type == LINK_REMINDER,
                    Reminder.target_id.in_(linked_ids),
                )
                .order_by(Reminder.created_at)
            ):
                minutes[rem.target_id] = rem.offset_minutes
        for t in tasks:
            ev = events.get(t.event_id) if t.event_id else None
            if ev is None:
                t.event = None
                t.event_reminder_minutes = None
                continue
            start, end = self.occurrence(t, ev)
            t.event = {
                "id": ev.id, "title": ev.title, "start_at": start, "end_at": end,
                "all_day": ev.all_day, "status": ev.status, "category": ev.category,
                "category_id": ev.category_id, "is_recurring": bool(ev.recurrence_rule),
            }  # fmt: skip
            t.event_reminder_minutes = minutes.get(t.id)
        return tasks

    # ---- reminder "before the event, if this isn't done" ---------------------------------
    def set_reminder(self, task: Task, minutes: int | None) -> None:
        """Replace the task's before-the-event reminder (None removes it). Caller commits."""
        purge_reminders(self, [(LINK_REMINDER, task.id)])
        if minutes is None or task.event_id is None:
            return
        rem = self.add(
            Reminder,
            target_type=LINK_REMINDER,
            target_id=task.id,
            offset_minutes=minutes,
            remind_at=None,
            channel="in_app",
            status=ReminderStatus.ACTIVE,
        )
        self.s.flush()
        self.record("create", "reminder", rem.id, None, snapshot(rem))

    # ---- defaults for a new link (ASTA approvals) ----------------------------------------
    def defaults(self, data: dict[str, Any]) -> int | None:
        """Fill the deadline and category of a task linked to an event from the user's link
        settings (only what is still empty) and return the reminder minutes to set, if any."""
        from app.services.preferences import PreferencesService

        ev, occ, start, end = self.resolve(data["event_id"], data.get("event_occurrence_start"))
        data["event_occurrence_start"] = occ
        p = PreferencesService(self.ctx).get()
        if data.get("deadline_at") is None and p.link_deadline_before_event:
            anchor = end if p.link_deadline_anchor == "end" else start
            data["deadline_at"] = anchor - timedelta(minutes=p.link_deadline_minutes)
        if not data.get("category") and not data.get("category_id") and p.link_take_category:
            data["category_id"] = ev.category_id
            data["category"] = None if ev.category_id else ev.category
        return p.link_remind_minutes if p.link_remind else None

    def guess(self, text: str) -> tuple[str, datetime | None] | None:
        """An upcoming event this text is clearly about, or None (ASTA suggestions)."""
        words = _words(text)
        if not words:
            return None
        lowered = f" {' '.join(re.findall(r'\w+', text.lower()))} "
        now = self.ctx.now
        occs = sorted(
            ScheduleService(self.ctx).event_occurrences(now, now + timedelta(days=GUESS_DAYS)),
            key=lambda o: o[1],
        )
        for ev, start, _ in occs:
            ew = _words(ev.title)
            phrase = " ".join(re.findall(r"\w+", ev.title.lower()))
            whole = len(phrase) >= 5 and f" {phrase} " in lowered
            hit = ew & words
            if whole or (len(hit) >= 2 and len(hit) / len(ew) >= 0.6):
                return ev.id, (start if ev.recurrence_rule else None)
        return None

    def suggest_into(self, kind: str, payload: dict[str, Any], evidence: dict[str, Any]) -> None:
        """Add a guessed event link to a task proposal that has none (the user still approves)."""
        if kind != "task" or payload.get("event_id"):
            return
        text = f"{payload.get('title') or ''} {payload.get('description') or ''}"
        found = self.guess(text)
        if found is None:
            return
        payload["event_id"] = found[0]
        if found[1] is not None:
            payload["event_occurrence_start"] = found[1].isoformat()
        evidence["event_link"] = "guessed"

    # ---- the event changed ---------------------------------------------------------------
    def _linked(self, ev: CalendarEvent) -> list[Task]:
        return list(
            self.s.scalars(
                select(Task).where(
                    Task.workspace_id == self.ctx.workspace_id, Task.event_id == ev.id
                )
            )
        )

    def after_event_update(self, ev: CalendarEvent, old_start: datetime, choice: str | None) -> int:
        """Apply ``choice`` (move | keep | unlink | cancel) to the event's linked tasks after an
        edit; occurrence links always follow a moved series. Returns how many tasks changed.
        The caller commits."""
        from app.services.tasks import TaskService

        tasks = self._linked(ev)
        delta = ev.start_at - old_start
        svc = TaskService(self.ctx)
        changed = 0
        for t in tasks:
            if choice == "unlink":
                svc.unlink(t)
                changed += 1
                continue
            changes: dict[str, Any] = {}
            if not ev.recurrence_rule:
                if t.event_occurrence_start is not None:  # no longer repeats: no occurrence
                    changes["event_occurrence_start"] = None
            elif t.event_occurrence_start is None:  # now repeats: the task is for the first one
                changes["event_occurrence_start"] = ev.start_at
            elif delta:
                changes["event_occurrence_start"] = t.event_occurrence_start + delta
            is_open = t.status in OPEN
            if choice == "move" and delta and is_open and t.deadline_at is not None:
                changes["deadline_at"] = t.deadline_at + delta
            if changes:
                svc._apply_update(t, changes)
                changed += 1
            if (
                choice == "move"
                and t.status == TaskStatus.MISSED
                and t.deadline_at is not None
                and t.deadline_at > self.ctx.now
            ):
                svc.set_status(t, TaskStatus.PENDING)
            if choice == "cancel" and ev.status == "canceled" and is_open:
                svc.set_status(t, TaskStatus.CANCELED)
                changed += 1
        return changed

    def before_event_delete(self, ev: CalendarEvent, choice: str | None) -> int:
        """Unlink (and with ``cancel`` also cancel) the tasks of an event about to be deleted."""
        from app.services.tasks import TaskService

        svc = TaskService(self.ctx)
        tasks = self._linked(ev)
        for t in tasks:
            if choice == "cancel" and t.status in OPEN:
                svc.set_status(t, TaskStatus.CANCELED)
            svc.unlink(t)
        return len(tasks)


__all__ = ["LINK_REMINDER", "LinkService", "matches"]
