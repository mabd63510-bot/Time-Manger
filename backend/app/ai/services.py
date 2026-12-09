"""The application-service ports ASTA tools may call (injected by the coordinator).

Only these ports exist. There is deliberately no shell, file-system, network-fetch or
source-code port, and no generic "execute". Implementations are thin adapters over
``app/services`` that reuse its validation, audit and conflict handling. Return values must be
JSON-serializable dicts (or pydantic models / lists of them).
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Protocol


class TasksPort(Protocol):
    def list_tasks(
        self,
        *,
        status: str | None,
        due_start: datetime | None,
        due_end: datetime | None,
        limit: int,
    ) -> list[dict[str, Any]]: ...

    def create_task(
        self,
        *,
        title: str,
        description: str | None,
        deadline_at: datetime | None,
        priority: str,
        kind: str,
        category: str | None,
        recurrence_rule: str | None = None,
    ) -> dict[str, Any]: ...

    def update_task(self, task_id: str, changes: dict[str, Any]) -> dict[str, Any]: ...

    def transition_task(self, task_id: str, to: str) -> dict[str, Any]: ...

    def delete_task(self, task_id: str) -> dict[str, Any]: ...

    def get_task(self, task_id: str) -> dict[str, Any]:
        """Read-only lookup used to describe a pending change (title, status, deadline)."""
        ...

    def bulk_move_deadlines(
        self, task_ids: list[str], deadline_at: datetime
    ) -> list[dict[str, Any]]:
        """All-or-none: either every task moves (each audited) or none does."""
        ...


class SessionsPort(Protocol):
    def list_sessions(
        self, *, start: datetime, end: datetime, task_id: str | None
    ) -> list[dict[str, Any]]: ...

    def create_session(
        self, *, task_id: str, start_at: datetime, end_at: datetime
    ) -> dict[str, Any]: ...

    def move_session(
        self, session_id: str, *, start_at: datetime, end_at: datetime
    ) -> dict[str, Any]: ...

    def get_session(self, session_id: str) -> dict[str, Any]: ...


class EventsPort(Protocol):
    def list_calendar(self, *, start: datetime, end: datetime) -> dict[str, Any]: ...

    def find_events(self, *, query: str, limit: int) -> list[dict[str, Any]]: ...

    def get_event(self, event_id: str) -> dict[str, Any]: ...

    def delete_event(self, event_id: str) -> dict[str, Any]: ...

    def create_event(
        self,
        *,
        title: str,
        start_at: datetime,
        end_at: datetime,
        location: str | None,
        is_fixed: bool,
        recurrence_rule: str | None = None,
    ) -> dict[str, Any]: ...


class NotesPort(Protocol):
    def search_notes(self, *, query: str, limit: int) -> list[dict[str, Any]]: ...

    def get_note(self, note_id: str) -> dict[str, Any]: ...

    def create_note(
        self, *, title: str, body: str, folder: str | None, tags: list[str]
    ) -> dict[str, Any]: ...

    def delete_note(self, note_id: str) -> dict[str, Any]: ...


class SchedulingPort(Protocol):
    """Deterministic availability (never AI). Returns ``{"status": "ok"|"impossible", ...}``."""

    def find_free_time(
        self, *, duration_minutes: int, start: datetime, end: datetime, limit: int
    ) -> dict[str, Any]: ...


class MemoryPort(Protocol):
    def search(self, query: str, *, k: int, token_budget: int) -> list[Any]: ...

    def add(self, *, kind: str, text: str, source: str | None, origin: str) -> Any: ...

    def delete(self, memory_id: str) -> bool: ...

    def get(self, memory_id: str) -> Any: ...


class AuditPort(Protocol):
    """Called for every ASTA tool outcome. ``detail`` never contains free text."""

    def record(
        self, *, action: str, tool: str, tier: str, status: str, detail: dict[str, Any]
    ) -> None: ...


class AstaServices(Protocol):
    tasks: TasksPort
    sessions: SessionsPort
    events: EventsPort
    notes: NotesPort
    scheduling: SchedulingPort
    memory: MemoryPort
    audit: AuditPort | None
