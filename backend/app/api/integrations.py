"""Integrations: connector status, calendar-feed subscriptions, URL import (Phase 12).

Feed addresses are secrets: they are accepted here, stored in the OS keychain and never returned.
"""

from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CtxDep, SettingsDep
from app.errors import ConfirmationRequired, NotFound
from app.integrations import CONNECTORS, connector_status
from app.services.feeds import MAX_INTERVAL, MIN_INTERVAL, FeedService

router = APIRouter(prefix="/integrations", tags=["integrations"])


class ConnectorOut(BaseModel):
    id: str
    display_name: str
    kind: str
    auth_type: str
    adapter: str | None
    status: str  # ready | needs_credentials | not_available
    detail: str
    implemented: bool
    required_permissions: list[str]
    scopes: list[str]
    capabilities: list[str]
    fallback: str


class ConnectorList(BaseModel):
    items: list[ConnectorOut]
    # Where feed addresses are kept: os_keychain | memory (lost on exit) | unavailable.
    secret_store: str = "unavailable"  # noqa: S105


class FeedIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: str = Field(min_length=1, max_length=1000, description="https:// or webcal:// address")
    label: str | None = Field(default=None, max_length=200)
    interval_minutes: int | None = Field(default=None, ge=MIN_INTERVAL, le=MAX_INTERVAL)


class FeedPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str | None = Field(default=None, max_length=200)
    interval_minutes: int | None = Field(default=None, ge=MIN_INTERVAL, le=MAX_INTERVAL)
    paused: bool | None = None


class FeedOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    label: str
    host: str
    status: str  # active | paused | error
    interval_minutes: int
    last_fetched_at: datetime | None
    last_success_at: datetime | None
    next_fetch_at: datetime | None
    consecutive_failures: int
    error_code: str | None
    items_imported: int
    created_at: datetime


class FeedList(BaseModel):
    items: list[FeedOut]


class RefreshOut(BaseModel):
    feed_id: str
    job_id: str | None
    not_modified: bool
    unchanged: bool
    items_created: int
    items_duplicate: int
    items_failed: int
    error_code: str | None


class FeedAddOut(FeedOut):
    refresh: RefreshOut | None = None


class FeedDeleteOut(BaseModel):
    source_items: int
    inbox_items: int
    kept_referenced: int
    # False: the keychain refused; the secret is deleted at the next start.
    secret_removed: bool = True


def _svc(request: Request, ctx: CtxDep, settings: SettingsDep) -> FeedService:
    return FeedService(ctx, settings, request.app.state.secrets)


@router.get("", response_model=ConnectorList)
def list_connectors(request: Request) -> ConnectorList:
    stt = request.app.state.asta.stt.status()
    out = []
    for c in CONNECTORS.values():
        status, detail = connector_status(
            c, stt_available=bool(stt.get("available")), stt_detail=str(stt.get("detail", ""))
        )
        out.append(
            ConnectorOut(
                id=c.id, display_name=c.display_name, kind=c.kind, auth_type=c.auth_type,
                adapter=c.adapter, status=status, detail=detail, implemented=c.implemented,
                required_permissions=list(c.required_permissions), scopes=list(c.scopes),
                capabilities=sorted(c.capabilities), fallback=c.fallback,
            )
        )  # fmt: skip
    return ConnectorList(items=out, secret_store=request.app.state.secrets.kind)


@router.get("/feeds", response_model=FeedList)
def list_feeds(request: Request, ctx: CtxDep, settings: SettingsDep) -> FeedList:
    svc = _svc(request, ctx, settings)
    return FeedList(items=[FeedOut.model_validate(f) for f in svc.all_feeds()])


@router.post("/feeds", response_model=FeedAddOut, status_code=201)
def add_feed(
    body: FeedIn,
    request: Request,
    ctx: CtxDep,
    settings: SettingsDep,
    refresh: Annotated[bool, Query(description="Fetch the feed right away.")] = True,
) -> FeedAddOut:
    """Subscribe to an iCalendar feed. Events go to the AI Inbox, never straight to the calendar."""
    svc = _svc(request, ctx, settings)
    feed = svc.subscribe(body.url, body.label, body.interval_minutes)
    summary: Any = svc.refresh(feed.id) if refresh else None
    feed = svc.get(feed.id)
    out = FeedAddOut.model_validate(feed)
    if summary is not None:
        out.refresh = RefreshOut(**vars(summary))
    return out


@router.patch("/feeds/{feed_id}", response_model=FeedOut)
def update_feed(
    feed_id: str, body: FeedPatch, request: Request, ctx: CtxDep, settings: SettingsDep
) -> FeedOut:
    svc = _svc(request, ctx, settings)
    feed = svc.update(
        feed_id, label=body.label, interval_minutes=body.interval_minutes, paused=body.paused
    )
    return FeedOut.model_validate(feed)


@router.post("/feeds/{feed_id}/refresh", response_model=RefreshOut)
def refresh_feed(
    feed_id: str,
    request: Request,
    ctx: CtxDep,
    settings: SettingsDep,
    force: Annotated[bool, Query(description="Ignore ETag / Last-Modified.")] = False,
) -> RefreshOut:
    return RefreshOut(**vars(_svc(request, ctx, settings).refresh(feed_id, force=force)))


@router.delete("/feeds/{feed_id}", response_model=FeedDeleteOut)
def delete_feed(
    feed_id: str,
    request: Request,
    ctx: CtxDep,
    settings: SettingsDep,
    delete_imported: Annotated[
        bool, Query(description="Also delete everything imported from this feed.")
    ] = False,
    confirm: Annotated[bool, Query()] = False,
) -> FeedDeleteOut:
    """Unsubscribe and remove the address from the keychain. Deleting imported data needs
    ``confirm=true``; calendar events already approved from the feed are kept."""
    if delete_imported and not confirm:
        raise ConfirmationRequired("Deleting imported items requires ?confirm=true.")
    return FeedDeleteOut(
        **_svc(request, ctx, settings).delete(feed_id, delete_imported=delete_imported)
    )


@router.post("/{connector_id}/connect", responses={409: {"description": "Needs credentials"}})
def connect(connector_id: str) -> None:
    """Start connecting a source. Credential sources answer 409 ``requires_owner_credentials``."""
    connector = CONNECTORS.get(connector_id)
    if connector is None:
        raise NotFound("Unknown integration")
    connector.connect()
