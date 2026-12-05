"""Shared service plumbing: request context, audit log, sync change log, snapshots."""

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, TypeVar
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.clock import Clock
from app.db.models import AuditLog, Base, SyncRecord, new_id
from app.domain.enums import Actor
from app.domain.recurrence import get_zone

M = TypeVar("M", bound=Base)

# Free text is never copied into the audit log: only its length and a short hash are kept.
FREE_TEXT_COLUMNS = {
    "title", "description", "location", "display_name", "folder", "tags", "body", "name",
    "filename", "text", "extracted_text", "proposed_payload", "evidence", "meta", "label",
    "arguments", "summary", "targets",
}  # fmt: skip


@dataclass
class Ctx:
    s: Session
    workspace_id: str
    clock: Clock
    actor: Actor = Actor.USER
    device_id: str = "local"
    _tz: ZoneInfo | None = field(default=None, repr=False)

    @property
    def now(self) -> datetime:
        return self.clock.now()


def redacted(value: Any) -> dict[str, Any]:
    text = json.dumps(value, ensure_ascii=False) if isinstance(value, list) else str(value)
    return {"chars": len(text), "sha256": hashlib.sha256(text.encode()).hexdigest()[:12]}


def snapshot(obj: Base) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for col in obj.__table__.columns:
        value = getattr(obj, col.key)
        if col.key in FREE_TEXT_COLUMNS and value is not None:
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
