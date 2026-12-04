"""Work sessions (time blocks). A missed session never changes its task (R-051)."""

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select

from app.db.models import Task, WorkSession
from app.domain.enums import Actor, SessionStatus, TaskStatus
from app.domain.transitions import check_session_transition, is_session_overdue
from app.errors import Conflict, NotFound, ValidationFailed
from app.scheduling.intervals import Interval
from app.services.base import BaseService, snapshot
from app.services.reminders import purge_reminders
from app.services.schedule import ScheduleService
from app.services.tasks import TaskService


class SessionService(BaseService):
    def get(self, session_id: str) -> WorkSession:
        ws = self.get_scoped(WorkSession, session_id)
        if ws is None:
            raise NotFound("Work session not found")
        return ws

    def _derive_missed(self, ws: WorkSession) -> bool:
        if not is_session_overdue(SessionStatus(ws.status), ws.end_at, self.ctx.now):
            return False
        before = snapshot(ws)
        ws.status = SessionStatus.MISSED
        ws.updated_at = self.ctx.now
        self.record("update", "work_session", ws.id, before, snapshot(ws), actor=Actor.SYSTEM)
        return True

    def sweep_missed(self) -> int:
        rows = self.s.scalars(
            select(WorkSession).where(
                WorkSession.workspace_id == self.ctx.workspace_id,
                WorkSession.status.in_([SessionStatus.PLANNED, SessionStatus.IN_PROGRESS]),
                WorkSession.end_at < self.ctx.now,
            )
        ).all()
        n = sum(self._derive_missed(w) for w in rows)
        if n:
            self.s.commit()
        return n

    def get_fresh(self, session_id: str) -> WorkSession:
        ws = self.get(session_id)
        if self._derive_missed(ws):
            self.s.commit()
        return ws

    def list_sessions(
        self,
        *,
        start: datetime | None = None,
        end: datetime | None = None,
        task_id: str | None = None,
        status: SessionStatus | None = None,
        limit: int = 200,
        offset: int = 0,
    ) -> list[WorkSession]:
        self.sweep_missed()
        q = select(WorkSession).where(WorkSession.workspace_id == self.ctx.workspace_id)
        if start:
            q = q.where(WorkSession.end_at > start)
        if end:
            q = q.where(WorkSession.start_at < end)
        if task_id:
            q = q.where(WorkSession.task_id == task_id)
        if status:
            q = q.where(WorkSession.status == status)
        return list(
            self.s.scalars(
                q.order_by(WorkSession.start_at, WorkSession.id).limit(limit).offset(offset)
            )
        )

    def create(self, data: dict[str, Any]) -> WorkSession:
        task = self.get_scoped(Task, data["task_id"])
        if task is None:
            raise NotFound("Task not found")
        if task.status in (TaskStatus.COMPLETED, TaskStatus.CANCELED):
            raise Conflict(
                f"Cannot schedule work on a {task.status} task.", code="task_not_schedulable"
            )
        conflicts = ScheduleService(self.ctx).check(
            [Interval(data["start_at"], data["end_at"], "work_session")],
            allow_conflict=data.get("allow_conflict", False),
        )
        ws = self.add(
            WorkSession,
            task_id=task.id,
            start_at=data["start_at"],
            end_at=data["end_at"],
            status=SessionStatus.PLANNED,
        )
        self.s.flush()
        after = snapshot(ws)
        if conflicts:
            after["conflict_override"] = True
        self.record("create", "work_session", ws.id, None, after)
        self.s.commit()
        return ws

    def update(self, session_id: str, changes: dict[str, Any]) -> WorkSession:
        ws = self.get_fresh(session_id)
        before = snapshot(ws)
        start = changes.get("start_at", ws.start_at)
        end = changes.get("end_at", ws.end_at)
        if end <= start:
            raise ValidationFailed("end_at must be after start_at")
        if end - start > timedelta(hours=24):
            raise ValidationFailed("a work session cannot exceed 24 hours")
        moved = start != ws.start_at or end != ws.end_at
        override = False
        if moved and ws.status != SessionStatus.CANCELED:
            override = bool(
                ScheduleService(self.ctx).check(
                    [Interval(start, end, "work_session")],
                    allow_conflict=changes.get("allow_conflict", False),
                    exclude_session=ws.id,
                )
            )
        ws.start_at, ws.end_at = start, end
        ws.updated_at = self.ctx.now
        after = snapshot(ws)
        if override:
            after["conflict_override"] = True
        self.record("update", "work_session", ws.id, before, after)
        self.s.commit()
        return ws

    def transition(
        self, session_id: str, to: SessionStatus, allow_conflict: bool = False
    ) -> WorkSession:
        ws = self.get_fresh(session_id)
        now = self.ctx.now
        check_session_transition(SessionStatus(ws.status), to, end_at=ws.end_at, now=now)
        if to == SessionStatus.PLANNED:
            ScheduleService(self.ctx).check(
                [Interval(ws.start_at, ws.end_at, "work_session")],
                allow_conflict=allow_conflict,
                exclude_session=ws.id,
            )
        before = snapshot(ws)
        ws.status = to
        ws.updated_at = now
        self.record("transition", "work_session", ws.id, before, snapshot(ws))
        self.s.commit()
        if to == SessionStatus.IN_PROGRESS:
            task = self.get_scoped(Task, ws.task_id)
            if task is not None and task.status == TaskStatus.PENDING:
                TaskService(self.ctx).transition(task.id, TaskStatus.IN_PROGRESS)
        return ws

    def delete(self, session_id: str) -> None:
        ws = self.get(session_id)
        self.record("delete", "work_session", ws.id, snapshot(ws), None)
        purge_reminders(self, [("work_session", ws.id)])
        self.s.delete(ws)
        self.s.commit()
        self.checkpoint()
