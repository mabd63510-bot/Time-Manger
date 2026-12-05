"""Health, preferences, profile, audit and read-only lists (empty in Phase 2)."""

from typing import Annotated

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from app import __version__
from app.api.deps import CtxDep
from app.api.schemas import (
    AuditList,
    AuditOut,
    ConversationOut,
    HealthOut,
    MemoryOut,
    PreferencesOut,
    PreferencesUpdate,
    ProfileOut,
    ProfileUpdate,
    SourceOut,
    UtcDt,
)
from app.services.calendar import ReadOnlyService
from app.services.preferences import PreferencesService, ProfileService

health = APIRouter(tags=["health"])
router = APIRouter()


@health.get("/health", response_model=HealthOut)
def get_health(ctx: CtxDep, request: Request) -> HealthOut:
    ctx.s.connection()  # fails (500) if the database is unreachable
    asta = getattr(request.app.state, "asta", None)
    # Unauthenticated: a static value from configuration, never a live probe of Ollama.
    # The live state (reachable, models installed) is in the authenticated GET /ai/status.
    ai = "connected" if asta is not None and asta.enabled else "not_connected"
    return HealthOut(status="ok", version=__version__, ai=ai, database="ok")  # type: ignore[arg-type]


@router.get("/preferences", response_model=PreferencesOut, tags=["preferences"])
def get_preferences(ctx: CtxDep) -> PreferencesOut:
    return PreferencesOut.model_validate(PreferencesService(ctx).get())


@router.patch("/preferences", response_model=PreferencesOut, tags=["preferences"])
def update_preferences(body: PreferencesUpdate, ctx: CtxDep) -> PreferencesOut:
    changes = body.model_dump(exclude_unset=True)
    return PreferencesOut.model_validate(PreferencesService(ctx).update(changes))


@router.get("/profile", response_model=ProfileOut, tags=["profile"])
def get_profile(ctx: CtxDep) -> ProfileOut:
    return ProfileOut.model_validate(ProfileService(ctx).get())


@router.patch("/profile", response_model=ProfileOut, tags=["profile"])
def update_profile(body: ProfileUpdate, ctx: CtxDep) -> ProfileOut:
    return ProfileOut.model_validate(ProfileService(ctx).update(body.display_name))


@router.get("/audit", response_model=AuditList, tags=["audit"])
def read_audit(
    ctx: CtxDep,
    entity: Annotated[str | None, Query(max_length=40)] = None,
    entity_id: Annotated[str | None, Query(max_length=36)] = None,
    actor: Annotated[str | None, Query(max_length=10)] = None,
    action: Annotated[str | None, Query(max_length=60)] = None,
    since: UtcDt | None = None,
    until: UtcDt | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> AuditList:
    rows, total = ReadOnlyService(ctx).audit(
        entity, entity_id, actor, limit, offset, action=action, since=since, until=until
    )
    return AuditList(items=[AuditOut.model_validate(r) for r in rows], total=total)


class _Page(BaseModel):
    total: int


class SourceList(_Page):
    items: list[SourceOut]


class MemoryList(_Page):
    items: list[MemoryOut]


class ConversationList(_Page):
    items: list[ConversationOut]


def _page(ctx: CtxDep, name: str, limit: int, offset: int) -> tuple[list, int]:  # type: ignore[type-arg]
    return ReadOnlyService(ctx).list_rows(name, limit, offset)


Limit = Annotated[int, Query(ge=1, le=500)]
Offset = Annotated[int, Query(ge=0, le=1_000_000)]


@router.get("/sources", response_model=SourceList, tags=["read-only"])
def list_sources(ctx: CtxDep, limit: Limit = 100, offset: Offset = 0) -> SourceList:
    rows, total = _page(ctx, "sources", limit, offset)
    return SourceList(items=[SourceOut.model_validate(r) for r in rows], total=total)


@router.get("/memories", response_model=MemoryList, tags=["read-only"])
def list_memories(ctx: CtxDep, limit: Limit = 100, offset: Offset = 0) -> MemoryList:
    rows, total = _page(ctx, "memories", limit, offset)
    return MemoryList(items=[MemoryOut.model_validate(r) for r in rows], total=total)


@router.get("/conversations", response_model=ConversationList, tags=["read-only"])
def list_conversations(ctx: CtxDep, limit: Limit = 100, offset: Offset = 0) -> ConversationList:
    rows, total = _page(ctx, "conversations", limit, offset)
    return ConversationList(items=[ConversationOut.model_validate(r) for r in rows], total=total)
