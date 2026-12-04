"""Shared service plumbing: request context, audit log, sync change log, snapshots."""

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

SENSITIVE_COLUMNS = {"body"}  # note bodies are never copied into the audit log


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


def snapshot(obj: Base) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for col in obj.__table__.columns:
        value = getattr(obj, col.key)
        if col.key in SENSITIVE_COLUMNS:
            out[f"{col.key}_chars"] = len(value or "")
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
