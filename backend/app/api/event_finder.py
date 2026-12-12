"""Find events in pasted text or an imported document, then add the ones the user picks.

Finding never writes anything. ``/add`` is the only call that creates events, and only the items
the user sent (after reviewing and maybe editing them).
"""

import datetime as dt
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator
from starlette.concurrency import run_in_threadpool

from app.api.deps import CtxDep
from app.services.event_finder import EventFinderService

router = APIRouter(prefix="/event-finder", tags=["event-finder"])

Weekday = Literal["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
_HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"


class FoundEventOut(BaseModel):
    id: int
    title: str
    repeat: Literal["weekly", "once"]
    weekday: Weekday | None
    date: dt.date | None
    start: str | None = Field(description="Local HH:MM, null for an all-day event")
    end: str | None
    evidence: str = Field(description="The line of the source the event was read from")
    source: Literal["table", "text"]
    count: int = Field(description="How many times the same event appeared in the source")
    exists: bool = Field(description="An event with this title and time is already in the calendar")


class FinderOut(BaseModel):
    events: list[FoundEventOut]
    ai: Literal["not_needed", "used", "off", "busy", "error"] = Field(
        description="not_needed: the table/line reader found events; otherwise what the AI did"
    )
    source_item_id: str | None = None


class FindTextIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=200_000)


class AddItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=1, max_length=200)
    repeat: Literal["weekly", "once"]
    weekday: Weekday | None = None
    date: dt.date | None = None
    start: str | None = Field(default=None, pattern=_HHMM)
    end: str | None = Field(default=None, pattern=_HHMM)
    location: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _day(self) -> "AddItem":
        if self.repeat == "weekly" and self.weekday is None:
            raise ValueError("A weekly event needs a weekday.")
        if self.repeat == "once" and self.date is None:
            raise ValueError("A one-time event needs a date.")
        return self


class AddIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[AddItem] = Field(min_length=1, max_length=100)
    starts_on: dt.date | None = Field(default=None, description="First day for weekly events")
    until: dt.date | None = Field(default=None, description="Last day weekly events repeat on")
    source_item_id: str | None = Field(default=None, max_length=64)


class AddOut(BaseModel):
    created: int
    ids: list[str]


def _ai_kw(request: Request) -> dict[str, object]:
    asta = request.app.state.asta
    return {"provider": asta.provider, "config": asta.config, "lock": asta.extract_lock}


def _out(svc_result) -> FinderOut:  # noqa: ANN001
    return FinderOut(
        events=[FoundEventOut(**e) for e in svc_result.events],
        ai=svc_result.ai,
        source_item_id=svc_result.source_item_id,
    )


@router.post("/text", response_model=FinderOut)
async def find_in_text(body: FindTextIn, ctx: CtxDep, request: Request) -> FinderOut:
    """Suggest events in pasted text. The text is not saved."""
    svc = EventFinderService(ctx)
    kw = _ai_kw(request)
    res = await run_in_threadpool(lambda: svc.find_in_text(body.text, **kw))  # type: ignore[arg-type]
    return _out(res)


@router.post("/documents/{document_id}", response_model=FinderOut)
async def find_in_document(document_id: str, ctx: CtxDep, request: Request) -> FinderOut:
    """Suggest events in an imported document (a timetable spreadsheet, a syllabus, ...)."""
    svc = EventFinderService(ctx)
    kw = _ai_kw(request)
    res = await run_in_threadpool(lambda: svc.find_in_document(document_id, **kw))  # type: ignore[arg-type]
    return _out(res)


@router.post("/add", response_model=AddOut, status_code=201)
def add_events(body: AddIn, ctx: CtxDep) -> AddOut:
    """Create the events the user picked (weekly ones repeat until ``until`` when given)."""
    ids = EventFinderService(ctx).add(
        [i.model_dump() for i in body.items],
        starts_on=body.starts_on,
        until=body.until,
        source_item_id=body.source_item_id,
    )
    return AddOut(created=len(ids), ids=ids)
