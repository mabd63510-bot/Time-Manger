"""Daily check-in: "did these happen?" for past events and missed tasks.

What is asked about (the last ``LOOKBACK_DAYS`` days, oldest first):

* every **occurrence** of an event that has ended — one-time and repeating events alike (each
  week of a weekly class is its own question), unless the event is canceled or that occurrence
  was already answered;
* every task that was **missed** (its deadline passed and it is not done or canceled).

Answers:

* event ``done`` / ``skipped`` is stored per occurrence (``CheckInAnswer``); a skipped one-time
  event is also canceled, so it greys out in the calendar;
* task ``done`` completes it, ``skipped`` cancels it, ``today`` moves its deadline to today.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from typing import Any, Literal

from sqlalchemy import select

from app.db.models import CheckInAnswer, Task
from app.domain.enums import TaskStatus
from app.errors import NotFound, ValidationFailed
from app.services.base import BaseService
from app.services.events import EventService
from app.services.schedule import ScheduleService
from app.services.tasks import TaskService

LOOKBACK_DAYS = 7
MAX_ITEMS = 50
Answer = Literal["done", "skipped", "today"]


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


@dataclass
class AnswerIn:
    kind: Literal["event", "task"]
    id: str
    answer: Answer
    occurrence_start: datetime | None = None  # events only


class CheckInService(BaseService):
    def pending(self) -> list[dict[str, Any]]:
        now = self.ctx.now
        since = now - timedelta(days=LOOKBACK_DAYS)
        items: list[dict[str, Any]] = []

        answered = {
            (a.event_id, _aware(a.occurrence_start))
            for a in self.s.scalars(
                select(CheckInAnswer).where(
                    CheckInAnswer.workspace_id == self.ctx.workspace_id,
                    CheckInAnswer.occurrence_start >= since - timedelta(days=1),
                )
            )
        }
        for ev, start, end in ScheduleService(self.ctx).event_occurrences(since, now):
            start, end = _aware(start), _aware(end)
            if end > now or (ev.id, start) in answered:
                continue
            items.append(
                {
                    "kind": "event",
                    "id": ev.id,
                    "title": ev.title,
                    "start_at": start,
                    "end_at": end,
                    "all_day": ev.all_day,
                    "repeats": bool(ev.recurrence_rule),
                    "occurrence_start": start,
                }
            )

        TaskService(self.ctx).sweep_missed()
        tasks = self.s.scalars(
            select(Task).where(
                Task.workspace_id == self.ctx.workspace_id,
                Task.status == TaskStatus.MISSED,
                Task.deadline_at >= since,
                Task.deadline_at <= now,
            )
        )
        for t in tasks:
            assert t.deadline_at is not None
            items.append(
                {
                    "kind": "task",
                    "id": t.id,
                    "title": t.title,
                    "start_at": _aware(t.deadline_at),
                    "end_at": None,
                    "all_day": False,
                    "repeats": bool(t.recurrence_rule),
                    "occurrence_start": None,
                }
            )
        items.sort(key=lambda i: (i["start_at"], i["kind"], i["title"]))
        return items[:MAX_ITEMS]

    # ---- answers ---------------------------------------------------------------------------
    def answer(self, answers: list[AnswerIn]) -> int:
        for a in answers:
            if a.kind == "event":
                self._answer_event(a)
            else:
                self._answer_task(a)
        return len(answers)

    def _answer_event(self, a: AnswerIn) -> None:
        if a.answer == "today":
            raise ValidationFailed("An event can only be answered done or skipped.")
        if a.occurrence_start is None:
            raise ValidationFailed("Say which occurrence of the event (occurrence_start).")
        ev = EventService(self.ctx).get(a.id)
        when = _aware(a.occurrence_start).astimezone(UTC)
        if when > self.ctx.now:
            raise ValidationFailed("That occurrence has not happened yet.")
        row = self.s.scalar(
            select(CheckInAnswer).where(
                CheckInAnswer.workspace_id == self.ctx.workspace_id,
                CheckInAnswer.event_id == ev.id,
                CheckInAnswer.occurrence_start == when,
            )
        )
        before = None
        if row is None:
            row = self.add(CheckInAnswer, event_id=ev.id, occurrence_start=when, answer=a.answer)
        else:
            before = {"answer": row.answer}
            row.answer = a.answer
            row.updated_at = self.ctx.now
        self.s.flush()
        self.record(
            "update" if before else "create", "checkin", row.id, before, {"answer": a.answer}
        )
        self.s.commit()
        if a.answer == "skipped" and not ev.recurrence_rule and ev.status != "canceled":
            EventService(self.ctx).update(ev.id, {"status": "canceled"})

    def _answer_task(self, a: AnswerIn) -> None:
        svc = TaskService(self.ctx)
        task = svc.get(a.id)
        if task is None:  # pragma: no cover - get raises
            raise NotFound("Task not found")
        if a.answer == "done":
            svc.transition(task.id, TaskStatus.COMPLETED)
        elif a.answer == "skipped":
            svc.transition(task.id, TaskStatus.CANCELED)
        else:
            svc.update(task.id, {"deadline_at": self._today_deadline(task.deadline_at)})
            if svc.get(task.id).status == TaskStatus.MISSED:
                svc.transition(task.id, TaskStatus.PENDING)

    def _today_deadline(self, old: datetime | None) -> datetime:
        """Today at the old deadline's time of day if that is still ahead, else today 23:59."""
        zone = self.user_zone()
        now_local = self.ctx.now.astimezone(zone)
        clock = _aware(old).astimezone(zone).time() if old else time(23, 59)
        cand = datetime.combine(now_local.date(), clock, tzinfo=zone)
        if cand <= now_local:
            cand = datetime.combine(now_local.date(), time(23, 59), tzinfo=zone)
        return cand.astimezone(UTC)
