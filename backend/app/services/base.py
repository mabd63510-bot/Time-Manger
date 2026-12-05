"""Shared service plumbing: request context, audit log, sync change log, snapshots."""

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, TypeVar
from zoneinfo import ZoneInfo

from sqlalchemy import Boolean, Column, DateTime, Float, Integer, func, select
from sqlalchemy.orm import Session

from app.clock import Clock
from app.db.models import AuditLog, Base, SyncRecord, new_id
from app.db.types import UTCDateTime
from app.domain.enums import Actor
from app.domain.recurrence import get_zone

M = TypeVar("M", bound=Base)

# Audit snapshots use an ALLOW-LIST (finding #6 of the 2026-12-05 review). Only these are stored in
# clear: primary/foreign keys, numbers, booleans, timestamps, and the string columns named
# below, which hold enums, hashes or machine-generated values. Every other String/Text/JSON column
# (present or future) is reduced to ``{"chars", "sha256"}``, so a new free-text column is safe by
# default. Adding a name here needs a review; ``tests/test_review_fixes.py``
# (``test_audit_snapshot_is_an_allow_list_over_every_model``) pins this set.
# Hashes (``content_hash``, ``sha256``) and ``recurrence_rule`` are NOT listed: they are redacted.
SAFE_STRING_COLUMNS = frozenset({
    "status", "kind", "priority", "classification", "adapter", "role", "channel", "target_type",
    "week_start", "locale", "timezone", "preferred_time_of_day", "color_token", "error_code",
    "processing_status", "resolved_entity", "tier", "work_start", "work_end", "mime",
    "work_days", "actor", "origin", "target_id", "resolved_id",
    "conversation_id", "entity_id", "device_id", "tool_call_id",
})  # fmt: skip


@dataclass
class Ctx:
    s: Session
    workspace_id: str
    clock: Clock
    actor: Actor = Actor.USER
    device_id: str = "local"
    tool_call_id: str | None = None  # set for ASTA tool executions; written to every audit row
    _tz: ZoneInfo | None = field(default=None, repr=False)

    @property
    def now(self) -> datetime:
        return self.clock.now()


def redacted(value: Any) -> dict[str, Any]:
    text = (
        json.dumps(value, ensure_ascii=False, default=str)
        if isinstance(value, list | dict)
        else str(value)
    )
    return {"chars": len(text), "sha256": hashlib.sha256(text.encode()).hexdigest()[:12]}


def is_clear_column(col: Column[Any]) -> bool:
    """True if the column's value may be stored in the audit log as-is."""
    if isinstance(col.type, Integer | Float | Boolean | DateTime | UTCDateTime):
        return True
    key = col.key
    # Foreign keys and primary keys are ids; ``external_id`` (a source's own identifier) is not.
    return col.primary_key or bool(col.foreign_keys) or key in SAFE_STRING_COLUMNS


def snapshot(obj: Base) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for col in obj.__table__.columns:
        value = getattr(obj, col.key)
        if value is not None and not is_clear_column(col):
            out[col.key] = redacted(value)
            continue
        out[col.key] = value.isoformat() if isinstance(value, datetime) else value
    return out


class BaseService:
    def __init__(self, ctx: Ctx) -> None:
        self.ctx = ctx
        self.s = ctx.s

    def user_zone(self) -> ZoneInfo:
        if self.ctx._tz is None:
            from app.services.preferences import PreferencesService

            self.ctx._tz = get_zone(PreferencesService(self.ctx).get().timezone)
        return self.ctx._tz

    def add(self, model: type[M], **values: Any) -> M:
        now = self.ctx.now
        obj = model(
            id=new_id(), workspace_id=self.ctx.workspace_id, created_at=now, updated_at=now,
            **values,
        )  # fmt: skip
        self.s.add(obj)
        return obj

    def checkpoint(self) -> None:
        """Fold the WAL into the main file so deleted rows leave no readable copy (best effort)."""
        try:
            with self.s.get_bind().connect() as conn:
                conn.exec_driver_sql("PRAGMA wal_checkpoint(TRUNCATE)")
        except Exception:  # noqa: BLE001, S110 - never fail a request over housekeeping
            pass

    def get_scoped(self, model: type[M], obj_id: str) -> M | None:
        obj = self.s.get(model, obj_id)
        if obj is None or getattr(obj, "workspace_id", None) != self.ctx.workspace_id:
            return None
        return obj

    def record(
        self,
        op: str,
        entity: str,
        entity_id: str,
        before: dict[str, Any] | None,
        after: dict[str, Any] | None,
        actor: Actor | None = None,
    ) -> None:
        """Write an audit entry and a sync change-log row for one state change."""
        now = self.ctx.now
        self.add(
            AuditLog,
            actor=str(actor or self.ctx.actor),
            action=f"{entity}.{op}",
            entity=entity,
            entity_id=entity_id,
            before=before,
            after=after,
            at=now,
            tool_call_id=(self.ctx.tool_call_id or "")[:64] or None,
        )
        version = self.s.scalar(
            select(func.coalesce(func.max(SyncRecord.version), 0)).where(
                SyncRecord.entity == entity, SyncRecord.entity_id == entity_id
            )
        )
        self.add(
            SyncRecord,
            entity=entity,
            entity_id=entity_id,
            op=op,
            version=(version or 0) + 1,
            device_id=self.ctx.device_id,
            at=now,
        )
