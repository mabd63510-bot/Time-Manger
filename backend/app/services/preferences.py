from datetime import time
from typing import Any

from sqlalchemy import select

from app.db.models import UserPreferences, UserProfile, Workspace
from app.errors import ValidationFailed
from app.scheduling.availability import WorkHours
from app.services.base import BaseService, Ctx, snapshot

DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5]


def ensure_workspace(ctx_session, clock) -> str:  # noqa: ANN001
    """Single local workspace for Phase 2; created on first start."""
    ws = ctx_session.scalar(select(Workspace).order_by(Workspace.created_at).limit(1))
    if ws is None:
        now = clock.now()
        ws = Workspace(name="Local", created_at=now, updated_at=now)
        ctx_session.add(ws)
        ctx_session.flush()
        ctx_session.add(
            UserProfile(workspace_id=ws.id, display_name="", created_at=now, updated_at=now)
        )
        ctx_session.add(
            UserPreferences(
                workspace_id=ws.id, work_days=DEFAULT_WORK_DAYS, created_at=now, updated_at=now
            )  # fmt: skip
        )
        ctx_session.commit()
    return ws.id


def parse_hhmm(value: str) -> time:
    h, m = value.split(":")
    return time(int(h), int(m))


class PreferencesService(BaseService):
    def get(self) -> UserPreferences:
        prefs = self.s.scalar(
            select(UserPreferences).where(UserPreferences.workspace_id == self.ctx.workspace_id)
        )
        assert prefs is not None  # created with the workspace
        return prefs

    def update(self, changes: dict[str, Any]) -> UserPreferences:
        prefs = self.get()
        before = snapshot(prefs)
        merged = {**{k: getattr(prefs, k) for k in changes}, **changes}
        start = merged.get("work_start", prefs.work_start)
        end = merged.get("work_end", prefs.work_end)
        if parse_hhmm(end) <= parse_hhmm(start):
            raise ValidationFailed("work_end must be after work_start")
        for key, value in changes.items():
            setattr(prefs, key, value)
        prefs.updated_at = self.ctx.now
        self.record("update", "preferences", prefs.id, before, snapshot(prefs))
        self.s.commit()
        self.ctx._tz = None
        return prefs

    def work_hours(self) -> WorkHours:
        p = self.get()
        return WorkHours(parse_hhmm(p.work_start), parse_hhmm(p.work_end), frozenset(p.work_days))


class ProfileService(BaseService):
    def get(self) -> UserProfile:
        prof = self.s.scalar(
            select(UserProfile).where(UserProfile.workspace_id == self.ctx.workspace_id)
        )
        assert prof is not None
        return prof

    def update(self, display_name: str) -> UserProfile:
        prof = self.get()
        before = snapshot(prof)
        prof.display_name = display_name
        prof.updated_at = self.ctx.now
        self.record("update", "profile", prof.id, before, snapshot(prof))
        self.s.commit()
        return prof


__all__ = ["Ctx", "PreferencesService", "ProfileService", "ensure_workspace", "parse_hhmm"]
