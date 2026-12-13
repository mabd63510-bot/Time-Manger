"""Calendar view, availability, sweeps and read-only lists."""

from datetime import datetime
from typing import Any

from sqlalchemy import func, select

from app.db.models import (
    AuditLog,
    Conversation,
    Document,
    InboxItem,
    Memory,
    Source,
    Task,
    WorkSession,
)
from app.scheduling.availability import ImpossibleReport, Slot, find_slots, free_slots
from app.scheduling.intervals import Interval, pairwise_conflicts
from app.services.base import BaseService
from app.services.categories import DEFAULT_ICON, CategoryService
from app.services.links import LinkService, matches
from app.services.preferences import PreferencesService
from app.services.schedule import ScheduleService, conflict_dict
from app.services.sessions import SessionService
from app.services.tasks import TaskService


def run_sweep(ctx: Any) -> tuple[int, int]:
    """Derive missed tasks and missed sessions (independent: sessions never touch tasks)."""
    return TaskService(ctx).sweep_missed(), SessionService(ctx).sweep_missed()


class CalendarService(BaseService):
    def view(self, start: datetime, end: datetime) -> dict[str, Any]:
        run_sweep(self.ctx)
        sched = ScheduleService(self.ctx)
        items: list[dict[str, Any]] = []
        intervals: list[Interval] = []
        linked = LinkService(self.ctx).grouped()
        # Linked tasks are done during their event: the event block (with its done/total badge
        # and "Get ready" list) stands for them, so their deadlines are not drawn, and neither
        # are work sessions that fall inside the linked occurrence. Sessions at other times are
        # real reserved time and stay. See docs/adr/0018-linked-tasks-on-the-calendar.md.
        inside: list[tuple[str, datetime, datetime]] = []  # (task id, occurrence start, end)
        for ev, s, e in sched.event_occurrences(start, end, include_canceled=True):
            for t in linked.get(ev.id, []):
                if matches(t, ev, s):
                    inside.append((t.id, s, e))
            canceled = ev.status == "canceled"
            total, done = LinkService.counts(linked.get(ev.id, []), ev, s)
            items.append(
                {
                    "kind": "event",
                    "id": ev.id,
                    "title": ev.title,
                    "start_at": s,
                    "end_at": e,
                    "all_day": ev.all_day,
                    "status": "canceled" if canceled else "scheduled",
                    "is_fixed": ev.is_fixed,
                    "task_id": None,
                    "priority": None,
                    "category": ev.category,
                    "category_id": ev.category_id,
                    "linked_total": total,
                    "linked_done": done,
                }  # fmt: skip
            )
            if not ev.all_day and not canceled:
                intervals.append(Interval(s, e, "event", ev.id, ev.title, ev.is_fixed))
        titles = {
            t.id: t
            for t in self.s.scalars(select(Task).where(Task.workspace_id == self.ctx.workspace_id))
        }

        def hidden(ws: WorkSession) -> bool:
            return any(
                tid == ws.task_id and s <= ws.start_at and ws.end_at <= e for tid, s, e in inside
            )

        for ws in sched.sessions_in(start, end):
            if hidden(ws):
                continue
            task = titles.get(ws.task_id)
            items.append(
                {
                    "kind": "work_session",
                    "id": ws.id,
                    "title": task.title if task else "",
                    "start_at": ws.start_at,
                    "end_at": ws.end_at,
                    "all_day": False,
                    "status": ws.status,
                    "is_fixed": False,
                    "task_id": ws.task_id,
                    "priority": task.priority if task else None,
                    "category": task.category if task else None,
                    "category_id": task.category_id if task else None,
                    "event_id": task.event_id if task else None,
                }  # fmt: skip
            )
            intervals.append(Interval(ws.start_at, ws.end_at, "work_session", ws.id))
        for ws in self.s.scalars(  # canceled sessions are shown too, with their status
            select(WorkSession).where(
                WorkSession.workspace_id == self.ctx.workspace_id,
                WorkSession.status == "canceled",
                WorkSession.start_at < end,
                WorkSession.end_at > start,
            )
        ):
            if hidden(ws):
                continue
            task = titles.get(ws.task_id)
            items.append(
                {
                    "kind": "work_session",
                    "id": ws.id,
                    "title": task.title if task else "",
                    "start_at": ws.start_at,
                    "end_at": ws.end_at,
                    "all_day": False,
                    "status": ws.status,
                    "is_fixed": False,
                    "task_id": ws.task_id,
                    "priority": task.priority if task else None,
                    "category": task.category if task else None,
                    "category_id": task.category_id if task else None,
                    "event_id": task.event_id if task else None,
                }  # fmt: skip
            )
        for t in titles.values():
            if t.event_id is None and t.deadline_at is not None and start <= t.deadline_at < end:
                items.append(
                    {
                        "kind": "deadline",
                        "id": t.id,
                        "title": t.title,
                        "start_at": t.deadline_at,
                        "end_at": t.deadline_at,
                        "all_day": False,
                        "status": t.status,
                        "is_fixed": False,
                        "task_id": t.id,
                        "priority": t.priority,
                        "category": t.category,
                        "category_id": t.category_id,
                        "event_id": t.event_id,
                    }  # fmt: skip
                )
        cats = {c.id: c for c in CategoryService(self.ctx).list_all()}
        for item in items:
            cat = cats.get(item.get("category_id") or "")
            item["category_color"] = cat.color_token if cat else None
            item["category_icon"] = (cat.icon or DEFAULT_ICON) if cat else None
        items.sort(key=lambda i: (i["start_at"], i["kind"], i["id"]))
        conflicts = [
            {"a": conflict_dict(a), "b": conflict_dict(b)} for a, b in pairwise_conflicts(intervals)
        ]
        return {"start": start, "end": end, "items": items, "conflicts": conflicts}


class AvailabilityService(BaseService):
    def _inputs(self, start: datetime, end: datetime, slot: int | None):  # noqa: ANN202
        prefs = PreferencesService(self.ctx)
        p = prefs.get()
        busy = ScheduleService(self.ctx).busy(start, end, for_conflicts=False)
        return busy, prefs.work_hours(), self.user_zone(), slot or p.default_slot_minutes, p

    def slots(self, start: datetime, end: datetime, slot: int | None) -> tuple[list[Slot], int]:
        busy, wh, tz, slot_m, p = self._inputs(start, end, slot)
        return free_slots(start, end, busy, wh, tz, slot_m, p.buffer_minutes), slot_m

    def find(
        self, start: datetime, end: datetime, duration: int, slot: int | None, limit: int
    ) -> tuple[list[Slot] | ImpossibleReport, int]:
        busy, wh, tz, slot_m, p = self._inputs(start, end, slot)
        return find_slots(
            start, end, busy, wh, tz, slot_m, duration, p.buffer_minutes, limit
        ), slot_m


class ReadOnlyService(BaseService):
    MODELS = {
        "documents": Document, "sources": Source, "inbox": InboxItem,
        "memories": Memory, "conversations": Conversation,
    }  # fmt: skip

    def list_rows(self, name: str, limit: int, offset: int) -> tuple[list[Any], int]:
        model = self.MODELS[name]
        ws = model.workspace_id == self.ctx.workspace_id
        total = self.s.scalar(select(func.count()).select_from(model).where(ws)) or 0
        rows = self.s.scalars(
            select(model).where(ws).order_by(model.created_at.desc(), model.id).limit(limit)
            .offset(offset)
        )  # fmt: skip
        return list(rows), total

    def audit(
        self,
        entity: str | None,
        entity_id: str | None,
        actor: str | None,
        limit: int,
        offset: int,
        *,
        action: str | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> tuple[list[AuditLog], int]:
        conds = [AuditLog.workspace_id == self.ctx.workspace_id]
        if action:
            conds.append(AuditLog.action == action)
        if since:
            conds.append(AuditLog.at >= since)
        if until:
            conds.append(AuditLog.at < until)
        if entity:
            conds.append(AuditLog.entity == entity)
        if entity_id:
            conds.append(AuditLog.entity_id == entity_id)
        if actor:
            conds.append(AuditLog.actor == actor)
        total = self.s.scalar(select(func.count()).select_from(AuditLog).where(*conds)) or 0
        rows = self.s.scalars(
            select(AuditLog).where(*conds)
            .order_by(AuditLog.at.desc(), AuditLog.created_at.desc(), AuditLog.id)
            .limit(limit).offset(offset)
        )  # fmt: skip
        return list(rows), total
