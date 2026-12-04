"""Scheduling suggestions: proposals only; a separate confirm step creates the sessions."""

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import select

from app.db.models import Task, WorkSession
from app.domain.enums import SessionStatus, TaskStatus
from app.errors import Conflict, NotFound, ValidationFailed
from app.scheduling.intervals import Interval, overlaps
from app.scheduling.suggest import SuggestionParams, SuggestionResult, suggest_sessions
from app.services.base import BaseService, snapshot
from app.services.preferences import PreferencesService
from app.services.schedule import ScheduleService

MAX_SESSION = timedelta(hours=24)


def _minutes(a: datetime, b: datetime) -> int:
    return int((b - a).total_seconds() // 60)


class SuggestionService(BaseService):
    def _task(self, task_id: str) -> Task:
        task = self.get_scoped(Task, task_id)
        if task is None:
            raise NotFound("Task not found")
        if task.status in (TaskStatus.COMPLETED, TaskStatus.CANCELED):
            raise Conflict(
                f"Cannot schedule work on a {task.status} task.", code="task_not_schedulable"
            )
        return task

    def _planned_minutes(self, task: Task) -> int:
        """Minutes already accounted for: completed sessions and sessions still ahead."""
        rows = self.s.scalars(
            select(WorkSession).where(
                WorkSession.task_id == task.id,
                WorkSession.status.in_(
                    [SessionStatus.COMPLETED, SessionStatus.PLANNED, SessionStatus.IN_PROGRESS]
                ),
            )
        )
        total = 0
        for ws in rows:
            if ws.status == SessionStatus.COMPLETED or ws.end_at > self.ctx.now:
                total += _minutes(ws.start_at, ws.end_at)
        return total

    def suggest(self, data: dict[str, Any]) -> dict[str, Any]:
        task = self._task(data["task_id"])
        prefs = PreferencesService(self.ctx)
        p = prefs.get()
        now = self.ctx.now
        planned = self._planned_minutes(task)
        remaining = data.get("remaining_minutes")
        if remaining is None:
            if task.estimated_minutes is None:
                raise ValidationFailed(
                    "The task has no estimated_minutes; send remaining_minutes instead."
                )
            remaining = max(0, task.estimated_minutes - planned)
        start = max(data.get("start") or now, now)
        horizon = start + timedelta(days=data["horizon_days"])
        for limit in (data.get("end"), task.deadline_at):  # never beyond end or the deadline
            if limit is not None:
                horizon = min(horizon, limit)
        slot = data.get("slot_minutes") or p.default_slot_minutes
        buffer = p.buffer_minutes if data.get("buffer_minutes") is None else data["buffer_minutes"]
        preferred = str(data.get("preferred_time_of_day") or p.preferred_time_of_day)
        busy: list[Interval] = []
        if horizon > start:
            busy = ScheduleService(self.ctx).busy(start, horizon, for_conflicts=False)
        result: SuggestionResult = suggest_sessions(
            SuggestionParams(
                remaining_minutes=remaining,
                start=start,
                horizon_end=horizon,
                slot_minutes=slot,
                min_session_minutes=data["min_session_minutes"],
                max_session_minutes=data["max_session_minutes"],
                buffer_minutes=buffer,
                preferred=preferred,
            ),
            busy,
            prefs.work_hours(),
            self.user_zone(),
        )
        if remaining <= 0:
            status = "nothing_to_schedule"
        elif result.infeasibility is None:
            status = "complete"
        else:
            status = "partial" if result.proposals else "infeasible"
        infeasibility = result.infeasibility
        if infeasibility is not None and task.deadline_at is None:
            infeasibility.reasons.append("search_window_limited_no_deadline")
        return {
            "task_id": task.id,
            "status": status,
            "estimated_minutes": task.estimated_minutes,
            "already_planned_minutes": planned,
            "remaining_minutes": remaining,
            "proposed_minutes": result.proposed_minutes,
            "slot_minutes": slot,
            "window_start": start,
            "window_end": horizon,
            "deadline_at": task.deadline_at,
            "proposals": [
                {"start_at": x.start, "end_at": x.end, "minutes": x.minutes}
                for x in result.proposals
            ],
            "infeasibility": vars(infeasibility) if infeasibility else None,
        }

    def confirm(self, task_id: str, sessions: list[dict[str, Any]]) -> list[WorkSession]:
        """Create the chosen sessions atomically; every one is re-checked against current data."""
        task = self._task(task_id)
        now = self.ctx.now
        ordered = sorted(sessions, key=lambda x: x["start_at"])
        for i, item in enumerate(ordered):
            s, e = item["start_at"], item["end_at"]
            if e <= s or e - s > MAX_SESSION:
                raise ValidationFailed("each session must end after it starts and last at most 24h")
            if s < now:
                raise ValidationFailed("sessions cannot start in the past", details="in_past")
            if task.deadline_at is not None and e > task.deadline_at:
                raise ValidationFailed(
                    "sessions cannot end after the task deadline", details="after_deadline"
                )
            if i and overlaps(ordered[i - 1]["start_at"], ordered[i - 1]["end_at"], s, e):
                raise ValidationFailed("the proposed sessions overlap each other")
        ScheduleService(self.ctx).check(  # raises 409 schedule_conflict; never overrides
            [Interval(x["start_at"], x["end_at"], "work_session") for x in ordered],
            allow_conflict=False,
        )
        created = []
        for item in ordered:
            ws = self.add(
                WorkSession,
                task_id=task.id,
                start_at=item["start_at"],
                end_at=item["end_at"],
                status=SessionStatus.PLANNED,
            )
            self.s.flush()
            after = snapshot(ws)
            after["origin"] = "suggestion"
            self.record("create", "work_session", ws.id, None, after)
            created.append(ws)
        self.s.commit()
        return created
