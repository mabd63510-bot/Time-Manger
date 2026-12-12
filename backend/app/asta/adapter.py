"""``AstaServices`` over the application services (ASTA tools never touch the database directly).

Every call opens its own short session with ``actor = asta``, so the services' own audit entries
and task history are attributed to ASTA and every change reuses the normal validation, conflict
checks and missed-state rules. ASTA never overrides a conflict: ``allow_conflict`` is never set.
Return values are small JSON-friendly dicts. No audit entry ever contains free text.
"""

from __future__ import annotations

import hashlib
import re
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.ai.memory import MemoryItem, SqliteMemoryStore
from app.ai.prompts import ImportedText, untrusted_block
from app.context import TOOL_CALL_ID
from app.db.models import AuditLog, CalendarEvent, Task, WorkSession
from app.domain.enums import Actor, TaskStatus
from app.errors import ValidationFailed
from app.services.base import BaseService, Ctx
from app.services.calendar import AvailabilityService, CalendarService
from app.services.events import EventService
from app.services.notes import NoteService
from app.services.sessions import SessionService
from app.services.tasks import TaskService

MAX_RANGE = timedelta(days=366)
MAX_ITEMS = 100
NOTE_BODY_CHARS = 4000


def _utc(dt: datetime | None) -> datetime | None:
    return dt.astimezone(UTC) if dt is not None else None


def _iso(dt: datetime | None) -> str | None:
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z") if dt else None


def _untrusted(text: str, what: str) -> str:
    """Imported text (a record that came from the AI Inbox) is wrapped as untrusted data, with the
    same delimiters and defanging as every other untrusted block, even inside a tool result."""
    return untrusted_block(ImportedText("imported", what, text), limit=NOTE_BODY_CHARS)


def _task(t: Task) -> dict[str, Any]:
    out = _task_plain(t)
    if t.source_item_id:  # created by approving an imported proposal: its text is untrusted
        out["title"] = _untrusted(t.title, "task title")
        out["imported"] = True
    return out


def _task_plain(t: Task) -> dict[str, Any]:
    return {
        "id": t.id,
        "title": t.title,
        "status": t.status,
        "priority": t.priority,
        "kind": t.kind,
        "deadline_at": _iso(t.deadline_at),
        "category": t.category,
        "estimated_minutes": t.estimated_minutes,
    }


def _session(ws: WorkSession, title: str | None = None) -> dict[str, Any]:
    out = {
        "id": ws.id,
        "task_id": ws.task_id,
        "start_at": _iso(ws.start_at),
        "end_at": _iso(ws.end_at),
        "status": ws.status,
    }
    if title is not None:
        out["task_title"] = title
    return out


def _range(start: datetime, end: datetime) -> tuple[datetime, datetime]:
    start, end = start.astimezone(UTC), end.astimezone(UTC)
    if end <= start:
        raise ValidationFailed("end must be after start")
    if end - start > MAX_RANGE:
        raise ValidationFailed("range cannot exceed 366 days")
    return start, end


class _Port:
    def __init__(self, state: Any) -> None:
        self._state = state

    @contextmanager
    def ctx(self) -> Iterator[Ctx]:
        st = self._state
        with Session(st.engine, expire_on_commit=False) as s:
            yield Ctx(
                s, st.workspace_id, st.clock, actor=Actor.ASTA, tool_call_id=TOOL_CALL_ID.get()
            )


class TasksAdapter(_Port):
    def list_tasks(
        self,
        *,
        status: str | None,
        due_start: datetime | None,
        due_end: datetime | None,
        limit: int,
    ) -> list[dict[str, Any]]:
        with self.ctx() as c:
            rows, _ = TaskService(c).list_tasks(
                status=TaskStatus(status) if status else None,
                due_start=_utc(due_start),
                due_end=_utc(due_end),
                limit=min(limit, MAX_ITEMS),
            )
            return [_task(t) for t in rows]

    def get_task(self, task_id: str) -> dict[str, Any]:
        with self.ctx() as c:
            t = TaskService(c).get(task_id)
            out = _task(t)
            if t.source_item_id:
                out["description"] = _untrusted(t.description[:500], "task description")
            else:
                out["description"] = t.description[:500]
            return out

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
    ) -> dict[str, Any]:
        with self.ctx() as c:
            t = TaskService(c).create(
                {
                    "title": title,
                    "description": description or "",
                    "deadline_at": _utc(deadline_at),
                    "priority": priority,
                    "kind": kind,
                    "category": category,
                    "recurrence_rule": recurrence_rule,
                }
            )
            return _task(t)

    def update_task(self, task_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        changes = dict(changes)
        if "deadline_at" in changes:
            changes["deadline_at"] = _utc(changes["deadline_at"])
        with self.ctx() as c:
            return _task(TaskService(c).update(task_id, changes))

    def transition_task(self, task_id: str, to: str) -> dict[str, Any]:
        with self.ctx() as c:
            task, nxt = TaskService(c).transition(task_id, TaskStatus(to))
            return {"task": _task(task), "next_task": _task(nxt) if nxt else None}

    def delete_task(self, task_id: str) -> dict[str, Any]:
        with self.ctx() as c:
            TaskService(c).delete(task_id, None)  # refuses (task_has_subtasks) rather than guess
            return {"deleted": True, "id": task_id}

    def bulk_move_deadlines(
        self, task_ids: list[str], deadline_at: datetime
    ) -> list[dict[str, Any]]:
        with self.ctx() as c:
            rows = TaskService(c).bulk_set_deadline(task_ids, _utc(deadline_at))  # type: ignore[arg-type]
            return [_task(t) for t in rows]


class SessionsAdapter(_Port):
    def list_sessions(
        self, *, start: datetime, end: datetime, task_id: str | None
    ) -> list[dict[str, Any]]:
        start, end = _range(start, end)
        with self.ctx() as c:
            rows = SessionService(c).list_sessions(
                start=start, end=end, task_id=task_id, limit=MAX_ITEMS
            )
            return [_session(w) for w in rows]

    def get_session(self, session_id: str) -> dict[str, Any]:
        with self.ctx() as c:
            ws = SessionService(c).get(session_id)
            task = c.s.get(Task, ws.task_id)
            return _session(ws, task.title if task else "")

    def create_session(
        self, *, task_id: str, start_at: datetime, end_at: datetime
    ) -> dict[str, Any]:
        with self.ctx() as c:
            ws = SessionService(c).create(
                {"task_id": task_id, "start_at": _utc(start_at), "end_at": _utc(end_at)}
            )
            return _session(ws)

    def move_session(
        self, session_id: str, *, start_at: datetime, end_at: datetime
    ) -> dict[str, Any]:
        with self.ctx() as c:
            ws = SessionService(c).update(
                session_id, {"start_at": _utc(start_at), "end_at": _utc(end_at)}
            )
            return _session(ws)


class EventsAdapter(_Port):
    def list_calendar(self, *, start: datetime, end: datetime) -> dict[str, Any]:
        start, end = _range(start, end)
        with self.ctx() as c:
            view = CalendarService(c).view(start, end)
            ids = [i["id"] for i in view["items"]]
            imported = set(
                c.s.scalars(
                    select(CalendarEvent.id).where(
                        CalendarEvent.workspace_id == c.workspace_id,
                        CalendarEvent.id.in_(ids),
                        CalendarEvent.source_item_id.is_not(None),
                    )
                )
            ) | set(
                c.s.scalars(
                    select(Task.id).where(
                        Task.workspace_id == c.workspace_id,
                        Task.id.in_(ids + [i.get("task_id") or "" for i in view["items"]]),
                        Task.source_item_id.is_not(None),
                    )
                )
            )

        def _is_imported(i: dict[str, Any]) -> bool:
            return i["id"] in imported or (i.get("task_id") or "") in imported

        items = [
            {
                "kind": i["kind"],
                "id": i["id"],
                "title": _untrusted(i["title"], "title") if _is_imported(i) else i["title"],
                **({"imported": True} if _is_imported(i) else {}),
                "start_at": _iso(i["start_at"]),
                "end_at": _iso(i["end_at"]),
                "status": i["status"],
                "is_fixed": i["is_fixed"],
            }
            for i in view["items"][:MAX_ITEMS]
        ]
        return {"items": items, "total": len(view["items"]), "conflicts": len(view["conflicts"])}

    def create_event(
        self,
        *,
        title: str,
        start_at: datetime,
        end_at: datetime,
        location: str | None,
        is_fixed: bool,
        recurrence_rule: str | None = None,
    ) -> dict[str, Any]:
        with self.ctx() as c:
            ev = EventService(c).create(
                {
                    "title": title,
                    "start_at": _utc(start_at),
                    "end_at": _utc(end_at),
                    "location": location,
                    "is_fixed": is_fixed,
                    "all_day": False,
                    "recurrence_rule": recurrence_rule,
                }
            )  # no allow_conflict: a clash returns schedule_conflict to the user, never overridden
            return {"id": ev.id, "start_at": _iso(ev.start_at), "end_at": _iso(ev.end_at)}

    @staticmethod
    def _event(ev: CalendarEvent) -> dict[str, Any]:
        return {
            "id": ev.id,
            "title": _untrusted(ev.title, "event title") if ev.source_item_id else ev.title,
            "start_at": _iso(ev.start_at),
            "end_at": _iso(ev.end_at),
            "repeats": ev.recurrence_rule,
            "status": ev.status,
        }

    def find_events(self, *, query: str, limit: int) -> list[dict[str, Any]]:
        # Any word of the query matches ("dentist appointment" finds "Dentist").
        words = [w for w in query.replace("%", "").replace("_", "").split() if len(w) >= 2][:8]
        if not words:
            return []
        with self.ctx() as c:
            rows = c.s.scalars(
                select(CalendarEvent)
                .where(
                    CalendarEvent.workspace_id == c.workspace_id,
                    or_(*[CalendarEvent.title.ilike(f"%{w}%") for w in words]),
                )
                .order_by(CalendarEvent.start_at)
                .limit(min(limit, 20))
            ).all()
            return [self._event(ev) for ev in rows]

    def get_event(self, event_id: str) -> dict[str, Any]:
        with self.ctx() as c:
            return self._event(EventService(c).get(event_id))

    def delete_event(self, event_id: str) -> dict[str, Any]:
        with self.ctx() as c:
            EventService(c).delete(event_id)
            return {"deleted": event_id}


class NotesAdapter(_Port):
    def search_notes(self, *, query: str, limit: int) -> list[dict[str, Any]]:
        with self.ctx() as c:
            rows = NoteService(c).search(q=query, limit=min(limit, 20))
            return [
                {
                    "id": n.id,
                    "title": _untrusted(n.title, "note title") if n.source_item_id else n.title,
                    "snippet": _untrusted(snip[:200], "note snippet")
                    if n.source_item_id
                    else snip[:200],
                    **({"imported": True} if n.source_item_id else {}),
                }
                for n, snip in rows
            ]

    def get_note(self, note_id: str) -> dict[str, Any]:
        with self.ctx() as c:
            n = NoteService(c).get(note_id)
            imported = bool(n.source_item_id)
            return {
                "id": n.id,
                "title": _untrusted(n.title, "note title") if imported else n.title,
                "folder": n.folder,
                "tags": n.tags,
                "body": (
                    _untrusted(n.body[:NOTE_BODY_CHARS], "note body")
                    if imported
                    else n.body[:NOTE_BODY_CHARS]
                ),
                "truncated": len(n.body) > NOTE_BODY_CHARS,
                **({"imported": True} if imported else {}),
            }

    def create_note(
        self, *, title: str, body: str, folder: str | None, tags: list[str]
    ) -> dict[str, Any]:
        with self.ctx() as c:
            n = NoteService(c).create(
                {"title": title, "body": body, "folder": folder or "", "tags": tags}
            )
            return {"id": n.id, "title": n.title}

    def delete_note(self, note_id: str) -> dict[str, Any]:
        with self.ctx() as c:
            NoteService(c).delete(note_id)
            return {"deleted": True, "id": note_id}


class SchedulingAdapter(_Port):
    def find_free_time(
        self, *, duration_minutes: int, start: datetime, end: datetime, limit: int
    ) -> dict[str, Any]:
        start, end = _range(start, end)
        with self.ctx() as c:
            result, slot = AvailabilityService(c).find(start, end, duration_minutes, None, limit)
        if isinstance(result, list):
            return {
                "status": "ok",
                "slot_minutes": slot,
                "candidates": [{"start_at": _iso(s.start), "end_at": _iso(s.end)} for s in result],
            }
        return {"status": "impossible", "slot_minutes": slot, "impossible": dict(vars(result))}


class MemoryAdapter:
    def __init__(self, store: Any) -> None:
        self._store = store

    def search(self, query: str, *, k: int, token_budget: int) -> list[MemoryItem]:
        return self._store.search(query, k=k, token_budget=token_budget)

    def add(self, *, kind: str, text: str, source: str | None, origin: str) -> MemoryItem:
        return self._store.add(kind=kind, text=text, source=source, origin=origin)

    def delete(self, memory_id: str) -> bool:
        return self._store.delete(memory_id)

    def get(self, memory_id: str) -> MemoryItem | None:
        return self._store.get(memory_id)

    # list/update: the "latest memories" fallback and replacing an older fact about the same
    # thing need them (both silently did nothing in the running app before 2026-12-12).
    def list(self, *, limit: int = 100) -> list[MemoryItem]:
        return self._store.list(limit=limit)

    def update(self, memory_id: str, *, text: str) -> MemoryItem | None:
        return self._store.update(memory_id, text=text)


_SAFE_STR = re.compile(r"^[A-Za-z0-9_.:\- ]{0,64}$")


def clean_detail(detail: dict[str, Any]) -> dict[str, Any]:
    """Keep ids, enums, numbers, booleans and field names only; anything else is a hash."""
    out: dict[str, Any] = {}
    for k, v in detail.items():
        key = str(k)[:40]
        if (
            v is None
            or isinstance(v, bool | int | float)
            or isinstance(v, str)
            and _SAFE_STR.match(v)
        ):
            out[key] = v
        elif isinstance(v, list | tuple) and all(
            isinstance(x, str) and _SAFE_STR.match(x) for x in v
        ):
            out[key] = list(v)[:30]
        else:
            raw = str(v)
            out[key] = {"chars": len(raw), "sha256": hashlib.sha256(raw.encode()).hexdigest()[:12]}
    return out


class AuditAdapter(_Port):
    def record(
        self,
        *,
        action: str,
        tool: str,
        tier: str,
        status: str,
        detail: dict[str, Any],
        actor: str | None = None,  # user-driven memory edits are audited as the user
    ) -> None:
        with self.ctx() as c:
            svc = BaseService(c)
            svc.add(
                AuditLog,
                actor=str(Actor(actor)) if actor else str(Actor.ASTA),
                action=action[:60],
                entity="asta_tool",
                entity_id=tool[:36],
                before=None,
                after={"tier": tier, "status": status, **clean_detail(detail)},
                at=c.now,
                tool_call_id=str(detail.get("pending_id") or "")[:64] or None,
            )
            c.s.commit()


class LazyMemoryStore:
    """Opens the SQLite memory store on first use and closes it with the app.

    The tables come from migration 0005; this store never creates them. It uses its own
    connection (``check_same_thread=False``, serialized by the store's lock).
    """

    def __init__(self, db_path: Path, embedder: Any, embedding_model: str) -> None:
        self._db_path, self._embedder, self._model = db_path, embedder, embedding_model
        self._inner: SqliteMemoryStore | None = None
        self._conn: sqlite3.Connection | None = None
        self._lock = threading.Lock()

    def _store(self) -> SqliteMemoryStore:
        with self._lock:
            if self._inner is None:
                self._conn = sqlite3.connect(
                    self._db_path, check_same_thread=False, timeout=10, isolation_level="DEFERRED"
                )
                self._conn.execute("PRAGMA busy_timeout=5000")
                self._inner = SqliteMemoryStore(
                    self._conn,
                    embedder=self._embedder,
                    embedding_model=self._model,
                    create_schema=False,
                )
            return self._inner

    def close(self) -> None:
        with self._lock:
            if self._conn is not None:
                self._conn.close()
            self._conn = self._inner = None

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):
            raise AttributeError(name)
        return getattr(self._store(), name)


class AppAstaServices:
    """The object handed to ``build_ai``: one adapter per port."""

    def __init__(self, state: Any, memory_store: Any) -> None:
        self.tasks = TasksAdapter(state)
        self.sessions = SessionsAdapter(state)
        self.events = EventsAdapter(state)
        self.notes = NotesAdapter(state)
        self.scheduling = SchedulingAdapter(state)
        self.memory = MemoryAdapter(memory_store)
        self.audit = AuditAdapter(state)
