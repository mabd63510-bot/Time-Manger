"""Analytics summary (Phase 11): deterministic statistics from real data, no AI.

Everything is computed in the user's time zone (``preferences.timezone``): the day or week window,
the hour-of-day histogram and the day streaks. Deadlines stay separate from work sessions: a
missed session never counts as a missed deadline, and the other way round.
"""

from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import func, select

from app.db.models import Task, WorkSession
from app.domain.analytics import (
    accuracy,
    minutes_by_local_hour,
    streaks,
    top_hours,
    window,
)
from app.domain.enums import SessionStatus, TaskStatus
from app.services.base import BaseService
from app.services.calendar import run_sweep
from app.services.preferences import PreferencesService
from app.services.schedule import ScheduleService

STREAK_LOOKBACK_DAYS = 400


def _minutes(start: datetime, end: datetime) -> int:
    return round((end - start).total_seconds() / 60)


class AnalyticsService(BaseService):
    def summary(self, rng: str, day: date | None) -> dict[str, Any]:
        run_sweep(self.ctx)  # missed states are derived, so make them current first
        zone = self.user_zone()
        prefs = PreferencesService(self.ctx).get()
        today = self.ctx.now.astimezone(zone).date()
        first, days, start, end = window(day or today, rng, prefs.week_start, zone)
        ws = self.ctx.workspace_id

        def count(*conds: Any) -> int:
            q = select(func.count()).select_from(Task).where(Task.workspace_id == ws, *conds)
            return self.s.scalar(q) or 0

        in_deadline = (Task.deadline_at >= start, Task.deadline_at < end)
        tasks = {
            "completed": count(
                Task.status == TaskStatus.COMPLETED,
                Task.completed_at >= start,
                Task.completed_at < end,
            ),
            "canceled": count(
                Task.status == TaskStatus.CANCELED,
                Task.canceled_at >= start,
                Task.canceled_at < end,
            ),
            "missed": count(Task.status == TaskStatus.MISSED, *in_deadline),
            "due": count(Task.status != TaskStatus.CANCELED, *in_deadline),
        }
        sessions = list(
            self.s.scalars(
                select(WorkSession).where(
                    WorkSession.workspace_id == ws,
                    WorkSession.start_at >= start,
                    WorkSession.start_at < end,
                )
            )
        )
        return {
            "range": rng,
            "date": first,
            "days": days,
            "start_at": start,
            "end_at": end,
            "timezone": zone.key,
            "week_start": prefs.week_start,
            "tasks": tasks,
            "time": self._time(sessions),
            "estimate_accuracy": self._accuracy(start, end),
            "deadlines": self._deadlines(start, end),
            "busiest_hours": self._hours(zone, start, end),
            "streaks": self._streaks(zone, today, first, days, end),
        }

    # ---- planned vs actual ---------------------------------------------------------------
    @staticmethod
    def _time(sessions: list[WorkSession]) -> dict[str, int]:
        by_status: dict[str, int] = defaultdict(int)
        counts: dict[str, int] = defaultdict(int)
        for w in sessions:
            by_status[w.status] += _minutes(w.start_at, w.end_at)
            counts[w.status] += 1
        planned_statuses = [s for s in SessionStatus if s is not SessionStatus.CANCELED]
        return {
            "planned_minutes": sum(by_status[s] for s in planned_statuses),
            "actual_minutes": by_status[SessionStatus.COMPLETED],
            "missed_session_minutes": by_status[SessionStatus.MISSED],
            "planned_sessions": sum(counts[s] for s in planned_statuses),
            "completed_sessions": counts[SessionStatus.COMPLETED],
            "missed_sessions": counts[SessionStatus.MISSED],
            "canceled_sessions": counts[SessionStatus.CANCELED],
        }

    # ---- estimate vs actual, per category ------------------------------------------------
    def _accuracy(self, start: datetime, end: datetime) -> dict[str, Any]:
        """Tasks completed in the window that have an estimate: estimate against the minutes of
        their completed work sessions (all time). Tasks without any completed session are counted
        in ``without_sessions`` instead (the actual time is unknown, not zero)."""
        ws = self.ctx.workspace_id
        done = list(
            self.s.scalars(
                select(Task).where(
                    Task.workspace_id == ws,
                    Task.status == TaskStatus.COMPLETED,
                    Task.completed_at >= start,
                    Task.completed_at < end,
                    Task.estimated_minutes.is_not(None),
                    Task.estimated_minutes > 0,
                )
            )
        )
        actual: dict[str, int] = defaultdict(int)
        if done:
            for w in self.s.scalars(
                select(WorkSession).where(
                    WorkSession.workspace_id == ws,
                    WorkSession.status == SessionStatus.COMPLETED,
                    WorkSession.task_id.in_([t.id for t in done]),
                )
            ):
                actual[w.task_id] += _minutes(w.start_at, w.end_at)
        buckets: dict[str | None, dict[str, int]] = {}
        without = 0
        for t in done:
            if t.id not in actual:
                without += 1
                continue
            b = buckets.setdefault(t.category or None, {"tasks": 0, "est": 0, "act": 0})
            b["tasks"] += 1
            b["est"] += t.estimated_minutes or 0
            b["act"] += actual[t.id]
        categories = []
        for name in sorted(buckets, key=lambda n: (n is None, (n or "").lower())):
            b = buckets[name]
            ratio, verdict = accuracy(b["est"], b["act"])
            categories.append(
                {
                    "category": name, "tasks": b["tasks"], "estimated_minutes": b["est"],
                    "actual_minutes": b["act"], "ratio": ratio, "verdict": verdict,
                }
            )  # fmt: skip
        total_est = sum(b["est"] for b in buckets.values())
        total_act = sum(b["act"] for b in buckets.values())
        ratio, verdict = accuracy(total_est, total_act)
        return {
            "categories": categories,
            "overall": {
                "tasks": sum(b["tasks"] for b in buckets.values()),
                "estimated_minutes": total_est, "actual_minutes": total_act,
                "ratio": ratio, "verdict": verdict,
            },
            "without_sessions": without,
        }  # fmt: skip

    # ---- deadlines (never derived from sessions) -----------------------------------------
    def _deadlines(self, start: datetime, end: datetime) -> dict[str, int]:
        rows = self.s.scalars(
            select(Task).where(
                Task.workspace_id == self.ctx.workspace_id,
                Task.status != TaskStatus.CANCELED,
                Task.deadline_at >= start,
                Task.deadline_at < end,
            )
        )
        out = {"met": 0, "completed_late": 0, "missed": 0, "open": 0}
        for t in rows:
            assert t.deadline_at is not None
            if t.status == TaskStatus.COMPLETED and t.completed_at is not None:
                out["met" if t.completed_at <= t.deadline_at else "completed_late"] += 1
            elif t.status == TaskStatus.MISSED:
                out["missed"] += 1
            else:
                out["open"] += 1
        out["total"] = sum(out.values())
        return out

    # ---- busiest hours -------------------------------------------------------------------
    def _hours(self, zone: Any, start: datetime, end: datetime) -> dict[str, Any]:
        ws = self.ctx.workspace_id
        work = [
            (w.start_at, w.end_at)
            for w in self.s.scalars(
                select(WorkSession).where(
                    WorkSession.workspace_id == ws,
                    WorkSession.status != SessionStatus.CANCELED,
                    WorkSession.start_at < end,
                    WorkSession.end_at > start,
                )
            )
        ]
        events = [
            (s, e)
            for ev, s, e in ScheduleService(self.ctx).event_occurrences(start, end)
            if not ev.all_day
        ]
        w_min = minutes_by_local_hour(work, zone, start, end)
        e_min = minutes_by_local_hour(events, zone, start, end)
        total = [a + b for a, b in zip(w_min, e_min, strict=True)]
        return {
            "hours": [
                {
                    "hour": h, "work_minutes": w_min[h], "event_minutes": e_min[h],
                    "total_minutes": total[h],
                }
                for h in range(24)
            ],
            "top": top_hours(total),
        }  # fmt: skip

    # ---- streaks -------------------------------------------------------------------------
    def _streaks(
        self, zone: Any, today: date, first: date, days: int, end: datetime
    ) -> dict[str, int]:
        """Consecutive local days with at least one completed task, as of the last day of the
        window (or today if the window is still running or in the future)."""
        last = min(first + timedelta(days=days - 1), today)
        lookback = end - timedelta(days=STREAK_LOOKBACK_DAYS)
        done_days = {
            c.astimezone(zone).date()
            for c in self.s.scalars(
                select(Task.completed_at).where(
                    Task.workspace_id == self.ctx.workspace_id,
                    Task.status == TaskStatus.COMPLETED,
                    Task.completed_at >= lookback,
                    Task.completed_at < end,
                )
            )
            if c is not None
        }
        current, longest = streaks(done_days, last)
        return {"current_days": current, "longest_days": longest, "as_of": last}
