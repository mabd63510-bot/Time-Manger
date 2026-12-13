"""Reminders on tasks, work sessions, events and deadlines (deterministic due computation).

A reminder fires at an absolute ``remind_at`` or ``offset_minutes`` before its anchor: a task or
deadline reminder anchors on the task's ``deadline_at``, a work-session reminder on the session
start, an event reminder on the event start. For recurring events the next occurrence at or after
the reminder's baseline (creation, or the last dismissal) is used, so dismissing rolls it forward.
"""

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import func, or_, select

from app.db.models import CalendarEvent, Reminder, Task, WorkSession
from app.domain.enums import ReminderStatus, ReminderTarget, SessionStatus, TaskStatus
from app.domain.errors import DomainError
from app.domain.recurrence import expand_occurrences
from app.errors import Conflict, NotFound, ValidationFailed
from app.services.base import BaseService, snapshot

RECURRING_HORIZON = timedelta(days=400)
SCAN_LIMIT = 5000
PER_TARGET_CAP = 20  # reminders considered per task/session/event in one /reminders/due call
_TARGET_MODEL: dict[ReminderTarget, type] = {
    ReminderTarget.TASK: Task,
    ReminderTarget.DEADLINE: Task,
    ReminderTarget.LINKED_EVENT: Task,
    ReminderTarget.WORK_SESSION: WorkSession,
    ReminderTarget.EVENT: CalendarEvent,
}
_DONE_TASK = (TaskStatus.COMPLETED, TaskStatus.CANCELED)
_DONE_SESSION = (SessionStatus.COMPLETED, SessionStatus.CANCELED)


def purge_reminders(svc: BaseService, targets: list[tuple[str, str]]) -> None:
    """Delete (and audit) reminders of deleted items; ``targets`` are (target_type, id) pairs."""
    for target_type, target_id in targets:
        rows = svc.s.scalars(
            select(Reminder).where(
                Reminder.workspace_id == svc.ctx.workspace_id,
                Reminder.target_type == target_type,
                Reminder.target_id == target_id,
            )
        ).all()
        for rem in rows:
            svc.record("delete", "reminder", rem.id, snapshot(rem), None)
            svc.s.delete(rem)


class ReminderService(BaseService):
    def __init__(self, ctx: Any) -> None:
        super().__init__(ctx)
        self._cache: dict[tuple[type, str], Any] = {}  # filled by ``due`` (batched lookups)
        self.truncated = False

    # ---- lookups -------------------------------------------------------------------------
    def get(self, reminder_id: str) -> Reminder:
        rem = self.get_scoped(Reminder, reminder_id)
        if rem is None:
            raise NotFound("Reminder not found")
        return rem

    def _target(
        self, target_type: str, target_id: str
    ) -> Task | WorkSession | CalendarEvent | None:
        model = _TARGET_MODEL[ReminderTarget(target_type)]
        if (model, target_id) in self._cache:
            return self._cache[(model, target_id)]
        return self.get_scoped(model, target_id)

    def _finished(self, rem: Reminder, target: Any) -> bool:
        if isinstance(target, Task):
            return target.status in _DONE_TASK
        if isinstance(target, WorkSession):
            return target.status in _DONE_SESSION
        if isinstance(target, CalendarEvent):
            return target.status == "canceled"  # a canceled event stays silent; undo restores it
        return False

    def title_of(self, rem: Reminder) -> str | None:
        target = self._target(rem.target_type, rem.target_id)
        if isinstance(target, WorkSession):
            task = self._cache.get((Task, target.task_id)) or self.get_scoped(Task, target.task_id)
            return task.title if task else None
        return getattr(target, "title", None)

    # ---- trigger computation -------------------------------------------------------------
    def _anchor(self, target: Any, target_type: str | None = None) -> datetime | None:
        if isinstance(target, Task):
            if target_type == ReminderTarget.LINKED_EVENT:
                return self._linked_start(target)
            return target.deadline_at
        return target.start_at

    def _linked_start(self, task: Task) -> datetime | None:
        """Start of the event occurrence a task is linked to (None if unlinked or canceled)."""
        if task.event_id is None:
            return None
        ev = self._cache.get((CalendarEvent, task.event_id)) or self.get_scoped(
            CalendarEvent, task.event_id
        )
        if ev is None or ev.status == "canceled":
            return None
        if ev.recurrence_rule and task.event_occurrence_start is not None:
            return task.event_occurrence_start
        return ev.start_at

    def trigger_at(self, rem: Reminder) -> datetime | None:
        """When the reminder fires next (None if its target or anchor is gone)."""
        if rem.remind_at is not None:
            return rem.remind_at
        assert rem.offset_minutes is not None
        target = self._target(rem.target_type, rem.target_id)
        if target is None:
            return None
        offset = timedelta(minutes=rem.offset_minutes)
        if isinstance(target, CalendarEvent) and target.recurrence_rule:
            return self._recurring_trigger(rem, target, offset)
        anchor = self._anchor(target, rem.target_type)
        return None if anchor is None else anchor - offset

    def _recurring_trigger(
        self, rem: Reminder, ev: CalendarEvent, offset: timedelta
    ) -> datetime | None:
        assert ev.recurrence_rule is not None
        baseline = rem.dismissed_at or rem.created_at
        lo = baseline + offset
        try:
            occurrences = expand_occurrences(
                ev.recurrence_rule, ev.start_at, ev.end_at, ev.timezone or self.user_zone().key,
                lo, lo + RECURRING_HORIZON,
            )  # fmt: skip
        except (DomainError, OverflowError, ValueError):
            return None
        for start, _ in occurrences:
            trigger = start - offset
            if trigger > baseline or (rem.dismissed_at is None and trigger >= baseline):
                return trigger
        return None

    def view(self, rem: Reminder) -> dict[str, Any]:
        out = {c.key: getattr(rem, c.key) for c in Reminder.__table__.columns}
        out["trigger_at"] = self.trigger_at(rem)
        return out

    # ---- queries -------------------------------------------------------------------------
    def list_reminders(
        self,
        *,
        target_type: str | None,
        target_id: str | None,
        status: str | None,
        limit: int,
        offset: int,
    ) -> tuple[list[Reminder], int]:
        conds = [Reminder.workspace_id == self.ctx.workspace_id]
        if target_type:
            conds.append(Reminder.target_type == target_type)
        if target_id:
            conds.append(Reminder.target_id == target_id)
        if status:
            conds.append(Reminder.status == status)
        total = self.s.scalar(select(func.count()).select_from(Reminder).where(*conds)) or 0
        rows = self.s.scalars(
            select(Reminder)
            .where(*conds)
            .order_by(Reminder.created_at, Reminder.id)
            .limit(limit)
            .offset(offset)
        )
        return list(rows), total

    def due(self, until: datetime, limit: int) -> list[dict[str, Any]]:
        """Reminders whose time is at or before ``until``, oldest first.

        Excluded: dismissed reminders (except those on recurring events, which roll to the next
        occurrence), reminders whose item is completed or canceled, and reminders whose item or
        anchor no longer exists. A snoozed reminder becomes due again at ``snoozed_until``.

        Candidates are narrowed in SQL (status, absolute and snooze times), their targets are
        loaded in batches (no per-reminder queries), and at most ``PER_TARGET_CAP`` reminders of
        one item are considered; ``self.truncated`` reports whether any cap was hit.
        """
        self.truncated = False
        absolute_ok = or_(Reminder.remind_at.is_(None), Reminder.remind_at <= until)
        snooze_ok = or_(Reminder.status != ReminderStatus.SNOOZED, Reminder.snoozed_until <= until)
        not_dismissed = or_(
            Reminder.status != ReminderStatus.DISMISSED,
            Reminder.target_type == ReminderTarget.EVENT,  # recurring events roll forward
        )
        rows = self.s.scalars(
            select(Reminder)
            .where(
                Reminder.workspace_id == self.ctx.workspace_id, not_dismissed, absolute_ok,
                snooze_ok,
            )
            .order_by(Reminder.created_at, Reminder.id)
            .limit(SCAN_LIMIT + 1)
        ).all()  # fmt: skip
        if len(rows) > SCAN_LIMIT:
            self.truncated = True
            rows = rows[:SCAN_LIMIT]
        per_target: dict[tuple[str, str], int] = {}
        kept: list[Reminder] = []
        for rem in rows:
            key = (rem.target_type, rem.target_id)
            per_target[key] = per_target.get(key, 0) + 1
            if per_target[key] > PER_TARGET_CAP:
                self.truncated = True
                continue
            kept.append(rem)
        self._prefetch(kept)
        out: list[dict[str, Any]] = []
        for rem in kept:
            target = self._target(rem.target_type, rem.target_id)
            if target is None or self._finished(rem, target):
                continue
            recurring = isinstance(target, CalendarEvent) and bool(target.recurrence_rule)
            if rem.status == ReminderStatus.DISMISSED and not (
                recurring and rem.offset_minutes is not None
            ):
                continue
            trigger = self.trigger_at(rem)
            if trigger is None:
                continue
            due_at = trigger
            if rem.status == ReminderStatus.SNOOZED and rem.snoozed_until is not None:
                due_at = max(trigger, rem.snoozed_until)
            if due_at <= until:
                item = self.view(rem)
                item["due_at"] = due_at
                item["title"] = self.title_of(rem)
                out.append(item)
        out.sort(key=lambda i: (i["due_at"], i["id"]))
        if len(out) > limit:
            self.truncated = True
        return out[:limit]

    def _prefetch(self, rems: list[Reminder]) -> None:
        """Load every target (and the tasks behind work sessions) with one query per table."""
        ids: dict[type, set[str]] = {Task: set(), WorkSession: set(), CalendarEvent: set()}
        for rem in rems:
            model = _TARGET_MODEL[ReminderTarget(rem.target_type)]
            ids[model].add(rem.target_id)
        for model, wanted in ids.items():
            self._load(model, wanted)
        sessions = [self._cache[(WorkSession, i)] for i in ids[WorkSession]]
        self._load(Task, {w.task_id for w in sessions if w is not None} - ids[Task])

    def _load(self, model: type, wanted: set[str]) -> None:
        wanted = {i for i in wanted if (model, i) not in self._cache}
        found: set[str] = set()
        ids = sorted(wanted)
        for start in range(0, len(ids), 500):
            chunk = ids[start : start + 500]
            for obj in self.s.scalars(
                select(model).where(
                    model.workspace_id == self.ctx.workspace_id,  # type: ignore[attr-defined]
                    model.id.in_(chunk),  # type: ignore[attr-defined]
                )
            ):
                self._cache[(model, obj.id)] = obj
                found.add(obj.id)
        for missing in wanted - found:
            self._cache[(model, missing)] = None

    # ---- commands ------------------------------------------------------------------------
    def _check_anchor(self, target_type: str, target: Any, offset: int | None) -> None:
        if target_type == ReminderTarget.LINKED_EVENT:
            if offset is None or getattr(target, "event_id", None) is None:
                raise ValidationFailed(
                    "A linked_event reminder needs offset_minutes and a task linked to an event."
                )
            return
        if offset is None:
            return
        if self._anchor(target) is None:
            raise ValidationFailed(
                f"A relative reminder on a {target_type} needs the task to have a deadline_at."
            )

    def create(self, data: dict[str, Any]) -> Reminder:
        target = self._target(data["target_type"], data["target_id"])
        if target is None:
            raise NotFound("Reminder target not found")
        self._check_anchor(str(data["target_type"]), target, data.get("offset_minutes"))
        rem = self.add(
            Reminder,
            target_type=str(data["target_type"]),
            target_id=data["target_id"],
            offset_minutes=data.get("offset_minutes"),
            remind_at=data.get("remind_at"),
            channel="in_app",
            status=ReminderStatus.ACTIVE,
        )
        self.s.flush()
        self.record("create", "reminder", rem.id, None, snapshot(rem))
        self.s.commit()
        return rem

    def update(self, reminder_id: str, changes: dict[str, Any]) -> Reminder:
        rem = self.get(reminder_id)
        before = snapshot(rem)
        if changes.get("offset_minutes") is not None:
            target = self._target(rem.target_type, rem.target_id)
            if target is None:
                raise NotFound("Reminder target not found")
            self._check_anchor(rem.target_type, target, changes["offset_minutes"])
            rem.offset_minutes, rem.remind_at = changes["offset_minutes"], None
        elif changes.get("remind_at") is not None:
            rem.remind_at, rem.offset_minutes = changes["remind_at"], None
        rem.status = ReminderStatus.ACTIVE  # rescheduling re-arms it
        rem.snoozed_until = rem.dismissed_at = None
        rem.updated_at = self.ctx.now
        self.s.flush()
        self.record("update", "reminder", rem.id, before, snapshot(rem))
        self.s.commit()
        return rem

    def dismiss(self, reminder_id: str) -> Reminder:
        rem = self.get(reminder_id)
        before = snapshot(rem)
        rem.status = ReminderStatus.DISMISSED
        rem.dismissed_at = self.ctx.now
        rem.snoozed_until = None
        rem.updated_at = self.ctx.now
        self.record("dismiss", "reminder", rem.id, before, snapshot(rem))
        self.s.commit()
        return rem

    def snooze(self, reminder_id: str, minutes: int | None, until: datetime | None) -> Reminder:
        rem = self.get(reminder_id)
        if rem.status == ReminderStatus.DISMISSED:
            raise Conflict("A dismissed reminder cannot be snoozed.", code="invalid_reminder_state")
        target = minutes and self.ctx.now + timedelta(minutes=minutes) or until
        assert target is not None
        if target <= self.ctx.now:
            raise ValidationFailed("Snooze time must be in the future.")
        before = snapshot(rem)
        rem.status = ReminderStatus.SNOOZED
        rem.snoozed_until = target
        rem.updated_at = self.ctx.now
        self.record("snooze", "reminder", rem.id, before, snapshot(rem))
        self.s.commit()
        return rem

    def delete(self, reminder_id: str) -> None:
        rem = self.get(reminder_id)
        self.record("delete", "reminder", rem.id, snapshot(rem), None)
        self.s.delete(rem)
        self.s.commit()
