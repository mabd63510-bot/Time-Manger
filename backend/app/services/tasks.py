"""Task use cases: CRUD, state machine, missed derivation, recurrence, subtasks."""

from datetime import datetime
from typing import Any

from sqlalchemy import func, literal_column, select

from app.db.models import Task, TaskHistory, WorkSession
from app.domain.enums import Actor, TaskStatus
from app.domain.recurrence import next_occurrence_after, validate_rrule
from app.domain.transitions import check_task_transition, is_task_overdue
from app.errors import Conflict, NotFound, ValidationFailed
from app.services.base import BaseService, snapshot
from app.services.categories import CategoryService
from app.services.links import LINK_REMINDER, LinkService
from app.services.reminders import purge_reminders

EDITABLE = (
    "kind", "title", "description", "priority", "category", "category_id", "deadline_at",
    "estimated_minutes", "recurrence_rule", "parent_task_id", "timezone", "event_id",
    "event_occurrence_start",
)  # fmt: skip
_UNSET = object()


def _s(value: Any) -> str | None:
    if value is None:
        return None
    return value.isoformat() if isinstance(value, datetime) else str(value)


class TaskService(BaseService):
    # ---- helpers -------------------------------------------------------------------------
    def get(self, task_id: str) -> Task:
        task = self.get_scoped(Task, task_id)
        if task is None:
            raise NotFound("Task not found")
        return task

    def _history(
        self, task: Task, field: str, old: Any, new: Any, actor: Actor | None = None
    ) -> None:
        self.add(
            TaskHistory,
            task_id=task.id,
            field=field,
            old_value=_s(old),
            new_value=_s(new),
            actor=str(actor or self.ctx.actor),
            at=self.ctx.now,
        )

    def _validate_recurrence(
        self, rule: str | None, deadline_at: datetime | None, zone_name: str | None
    ) -> str | None:
        if rule is None:
            return None
        if deadline_at is None:
            raise ValidationFailed("A recurring task needs a deadline_at to anchor the series.")
        return validate_rrule(
            rule,
            allow_count=False,
            zone_name=zone_name or self.user_zone().key,
            dtstart=deadline_at,
        )

    def _check_parent(self, task_id: str | None, parent_id: str | None) -> None:
        if parent_id is None:
            return
        if parent_id == task_id:
            raise ValidationFailed("A task cannot be its own subtask.")
        parent = self.get_scoped(Task, parent_id)
        if parent is None:
            raise NotFound("Parent task not found")
        if parent.parent_task_id is not None:
            raise ValidationFailed("Subtasks can only be one level deep.")
        if task_id is not None and self.s.scalar(
            select(func.count()).select_from(Task).where(Task.parent_task_id == task_id)
        ):
            raise ValidationFailed("A task that has subtasks cannot become a subtask.")

    def _check_link(self, task: Task | None, changes: dict[str, Any]) -> None:
        """Validate an event link in ``changes`` and store its occurrence in normal form."""
        if "event_id" not in changes and "event_occurrence_start" not in changes:
            return
        same = task is not None and changes.get("event_id", task.event_id) == task.event_id
        event_id = changes.get("event_id", task.event_id if task else None)
        if not event_id:
            changes["event_id"] = None
            changes["event_occurrence_start"] = None
            return
        occ = changes.get(
            "event_occurrence_start", task.event_occurrence_start if task and same else None
        )
        _, stored, _, _ = LinkService(self.ctx).resolve(event_id, occ)
        changes["event_id"] = event_id
        changes["event_occurrence_start"] = stored

    def unlink(self, task: Task) -> None:
        """Remove the task's event link (with history); the caller commits."""
        if task.event_id is not None:
            self._apply_update(task, {"event_id": None, "event_occurrence_start": None})

    def set_status(self, task: Task, to: TaskStatus) -> None:
        """Validated status change with history and audit; no commit, no next occurrence."""
        now = self.ctx.now
        current = TaskStatus(task.status)
        check_task_transition(current, to, deadline_at=task.deadline_at, now=now)
        before = snapshot(task)
        self._history(task, "status", current, to)
        task.status = to
        if to == TaskStatus.COMPLETED:
            task.completed_at, task.canceled_at = now, None
        elif to == TaskStatus.CANCELED:
            task.canceled_at, task.completed_at = now, None
        elif to == TaskStatus.PENDING:
            task.completed_at = task.canceled_at = None
        task.updated_at = now
        self.s.flush()
        self.record("transition", "task", task.id, before, snapshot(task))

    # ---- missed derivation ---------------------------------------------------------------
    def _derive_missed(self, task: Task) -> bool:
        if not is_task_overdue(TaskStatus(task.status), task.deadline_at, self.ctx.now):
            return False
        before = snapshot(task)
        self._history(task, "status", task.status, TaskStatus.MISSED, Actor.SYSTEM)
        task.status = TaskStatus.MISSED
        task.updated_at = self.ctx.now
        self.record("update", "task", task.id, before, snapshot(task), actor=Actor.SYSTEM)
        return True

    def sweep_missed(self) -> int:
        rows = self.s.scalars(
            select(Task).where(
                Task.workspace_id == self.ctx.workspace_id,
                Task.status.in_([TaskStatus.PENDING, TaskStatus.IN_PROGRESS]),
                Task.deadline_at < self.ctx.now,
            )
        ).all()
        n = sum(self._derive_missed(t) for t in rows)
        if n:
            self.s.commit()
        return n

    # ---- queries -------------------------------------------------------------------------
    def list_tasks(
        self,
        *,
        status: TaskStatus | None = None,
        priority: str | None = None,
        category: str | None = None,
        category_id: str | None = None,
        parent_id: str | None = None,
        event_id: str | None = None,
        due_start: datetime | None = None,
        due_end: datetime | None = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[list[Task], int]:
        self.sweep_missed()
        conds = [Task.workspace_id == self.ctx.workspace_id]
        if status:
            conds.append(Task.status == status)
        if priority:
            conds.append(Task.priority == priority)
        if category:
            conds.append(Task.category == category)
        if category_id:
            conds.append(Task.category_id == category_id)
        if parent_id:
            conds.append(Task.parent_task_id == parent_id)
        if event_id:
            conds.append(Task.event_id == event_id)
        if due_start:
            conds.append(Task.deadline_at >= due_start)
        if due_end:
            conds.append(Task.deadline_at < due_end)
        total = self.s.scalar(select(func.count()).select_from(Task).where(*conds)) or 0
        rows = self.s.scalars(
            select(Task)
            .where(*conds)
            .order_by(Task.deadline_at.is_(None), Task.deadline_at, Task.created_at, Task.id)
            .limit(limit)
            .offset(offset)
        ).all()
        return list(rows), total

    def get_fresh(self, task_id: str) -> Task:
        task = self.get(task_id)
        if self._derive_missed(task):
            self.s.commit()
        return task

    def history(self, task_id: str) -> list[TaskHistory]:
        self.get(task_id)
        return list(
            self.s.scalars(
                select(TaskHistory)
                .where(TaskHistory.task_id == task_id)
                .order_by(TaskHistory.at, literal_column("task_history.rowid"))
            )
        )

    # ---- commands ------------------------------------------------------------------------
    def create(self, data: dict[str, Any]) -> Task:
        rule = self._validate_recurrence(
            data.get("recurrence_rule"), data.get("deadline_at"), data.get("timezone")
        )
        self._check_parent(None, data.get("parent_task_id"))
        data = dict(data)
        reminder = data.pop("event_reminder_minutes", None)
        if data.get("event_id"):
            self._check_link(None, data)
        CategoryService(self.ctx).link(data)
        task = self.add(
            Task,
            kind=str(data.get("kind", "task")),
            title=data["title"],
            description=data.get("description", ""),
            priority=str(data.get("priority", "medium")),
            category=data.get("category"),
            category_id=data.get("category_id"),
            status=TaskStatus.PENDING,
            deadline_at=data.get("deadline_at"),
            estimated_minutes=data.get("estimated_minutes"),
            recurrence_rule=rule,
            recurrence_parent_id=data.get("recurrence_parent_id"),
            parent_task_id=data.get("parent_task_id"),
            timezone=data.get("timezone") or self.user_zone().key,
            source_item_id=data.get("source_item_id"),
            event_id=data.get("event_id"),
            event_occurrence_start=data.get("event_occurrence_start"),
        )
        self.s.flush()
        self._history(task, "created", None, task.title)
        self.record("create", "task", task.id, None, snapshot(task))
        if reminder is not None and task.event_id:
            LinkService(self.ctx).set_reminder(task, reminder)
        self.s.commit()
        return task

    def update(self, task_id: str, changes: dict[str, Any]) -> Task:
        task = self.get_fresh(task_id)
        changes = dict(changes)
        reminder = changes.pop("event_reminder_minutes", _UNSET)
        self._check_link(task, changes)
        self._apply_update(task, changes)
        if reminder is not _UNSET:
            LinkService(self.ctx).set_reminder(task, reminder)  # type: ignore[arg-type]
        self.s.commit()
        return task

    def bulk_set_deadline(self, task_ids: list[str], deadline_at: datetime) -> list[Task]:
        """Move several deadlines all-or-none in one transaction (each change is audited)."""
        ids = list(dict.fromkeys(task_ids))
        tasks = [self.get(i) for i in ids]  # NotFound before anything is changed
        try:
            for task in tasks:
                self._apply_update(task, {"deadline_at": deadline_at})
        except Exception:
            self.s.rollback()
            raise
        self.s.commit()
        return tasks

    def _apply_update(self, task: Task, changes: dict[str, Any]) -> None:
        """Validate and apply ``changes`` and write history and audit; the caller commits."""
        before = snapshot(task)
        new_deadline = changes.get("deadline_at", task.deadline_at)
        new_rule = changes.get("recurrence_rule", task.recurrence_rule)
        if "recurrence_rule" in changes or "deadline_at" in changes:
            changes["recurrence_rule"] = self._validate_recurrence(
                new_rule, new_deadline, changes.get("timezone") or task.timezone
            )
        if "parent_task_id" in changes:
            self._check_parent(task.id, changes["parent_task_id"])
        if "category" in changes or "category_id" in changes:
            CategoryService(self.ctx).link(changes)
        for key in EDITABLE:
            if key in changes and getattr(task, key) != changes[key]:
                self._history(task, key, getattr(task, key), changes[key])
                setattr(
                    task, key, str(changes[key]) if key in ("kind", "priority") else changes[key]
                )
        if "event_id" in changes and task.event_id is None:
            purge_reminders(self, [(LINK_REMINDER, task.id)])
        task.updated_at = self.ctx.now
        self.s.flush()
        self.record("update", "task", task.id, before, snapshot(task))

    def delete(self, task_id: str, subtasks: str | None) -> None:
        task = self.get(task_id)
        children = list(self.s.scalars(select(Task).where(Task.parent_task_id == task.id)))
        if children and subtasks not in ("delete", "detach"):
            raise Conflict(
                "This task has subtasks. Choose subtasks=delete or subtasks=detach.",
                code="task_has_subtasks",
                details={"subtask_count": len(children)},
            )
        for child in children:
            if subtasks == "delete":
                self._delete_one(child)
            else:
                before = snapshot(child)
                self._history(child, "parent_task_id", child.parent_task_id, None)
                child.parent_task_id = None
                child.updated_at = self.ctx.now
                self.record("update", "task", child.id, before, snapshot(child))
        self._delete_one(task, extra={"subtasks": subtasks, "subtask_count": len(children)})
        self.s.commit()
        self.checkpoint()

    def _delete_one(self, task: Task, extra: dict[str, Any] | None = None) -> None:
        sessions = list(self.s.scalars(select(WorkSession).where(WorkSession.task_id == task.id)))
        for ws in sessions:  # cascaded deletes are audited one by one
            self.record("delete", "work_session", ws.id, snapshot(ws), None)
        purge_reminders(
            self,
            [("task", task.id), ("deadline", task.id), (LINK_REMINDER, task.id)]
            + [("work_session", ws.id) for ws in sessions],
        )
        before = snapshot(task)
        before["deleted_work_sessions"] = len(sessions)
        before.update(extra or {})
        self.record("delete", "task", task.id, before, None)
        self.s.flush()
        self.s.delete(task)
        self.s.flush()

    def transition(self, task_id: str, to: TaskStatus) -> tuple[Task, Task | None]:
        task = self.get_fresh(task_id)
        self.set_status(task, to)
        nxt = self._spawn_next(task) if to == TaskStatus.COMPLETED else None
        self._derive_missed(task)  # e.g. reopening a task whose deadline already passed
        self.s.commit()
        return task, nxt

    def _spawn_next(self, task: Task) -> Task | None:
        if not task.recurrence_rule or task.deadline_at is None:
            return None
        zone = task.timezone or self.user_zone().key
        nxt = next_occurrence_after(
            task.recurrence_rule, task.deadline_at, zone, max(task.deadline_at, self.ctx.now)
        )
        if nxt is None:
            return None
        root = task.recurrence_parent_id or task.id
        exists = self.s.scalar(
            select(func.count())
            .select_from(Task)
            .where(
                Task.recurrence_parent_id == root,
                Task.deadline_at == nxt,
                Task.status != TaskStatus.CANCELED,
            )
        )
        if exists:
            return None
        child = self.add(
            Task,
            kind=task.kind,
            title=task.title,
            description=task.description,
            priority=task.priority,
            category=task.category,
            category_id=task.category_id,
            status=TaskStatus.PENDING,
            deadline_at=nxt,
            estimated_minutes=task.estimated_minutes,
            recurrence_rule=task.recurrence_rule,
            recurrence_parent_id=root,
            parent_task_id=task.parent_task_id,
            timezone=task.timezone,
        )
        self.s.flush()
        self._history(child, "created", None, f"next occurrence of {task.id}")
        self.record("create", "task", child.id, None, snapshot(child))
        return child
