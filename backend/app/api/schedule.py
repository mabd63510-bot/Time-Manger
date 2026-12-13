"""Work sessions, events, calendar and availability routers."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response

from app.api.deps import ConfirmDep, CtxDep, RangeDep
from app.api.schemas import (
    AvailabilityOut,
    CalendarOut,
    EventCreate,
    EventList,
    EventOccurrence,
    EventOut,
    EventUpdate,
    FindIn,
    FindOut,
    ImpossibleOut,
    SessionCreate,
    SessionOut,
    SessionTransitionIn,
    SessionUpdate,
    SlotOut,
    UtcDt,
)
from app.domain.enums import SessionStatus
from app.scheduling.availability import ImpossibleReport
from app.services.calendar import AvailabilityService, CalendarService
from app.services.events import EventService
from app.services.links import LinkService
from app.services.sessions import SessionService

sessions = APIRouter(prefix="/work-sessions", tags=["work-sessions"])
events = APIRouter(prefix="/events", tags=["events"])
calendar = APIRouter(tags=["calendar"])


@sessions.get("", response_model=list[SessionOut])
def list_sessions(
    ctx: CtxDep,
    start: UtcDt | None = None,
    end: UtcDt | None = None,
    task_id: Annotated[str | None, Query(max_length=36)] = None,
    status: SessionStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> list[SessionOut]:
    rows = SessionService(ctx).list_sessions(
        start=start, end=end, task_id=task_id, status=status, limit=limit, offset=offset
    )
    return [SessionOut.model_validate(r) for r in rows]


@sessions.post("", response_model=SessionOut, status_code=201)
def create_session(body: SessionCreate, ctx: CtxDep) -> SessionOut:
    return SessionOut.model_validate(SessionService(ctx).create(body.model_dump()))


@sessions.get("/{session_id}", response_model=SessionOut)
def get_session(session_id: str, ctx: CtxDep) -> SessionOut:
    return SessionOut.model_validate(SessionService(ctx).get_fresh(session_id))


@sessions.patch("/{session_id}", response_model=SessionOut)
def update_session(session_id: str, body: SessionUpdate, ctx: CtxDep) -> SessionOut:
    changes = body.model_dump(exclude_unset=True)
    for k in ("start_at", "end_at"):
        if k in changes and changes[k] is None:
            del changes[k]
    return SessionOut.model_validate(SessionService(ctx).update(session_id, changes))


@sessions.post("/{session_id}/transition", response_model=SessionOut)
def transition_session(session_id: str, body: SessionTransitionIn, ctx: CtxDep) -> SessionOut:
    ws = SessionService(ctx).transition(session_id, body.to, body.allow_conflict)
    return SessionOut.model_validate(ws)


@sessions.delete("/{session_id}", status_code=204, dependencies=[ConfirmDep])
def delete_session(session_id: str, ctx: CtxDep) -> Response:
    SessionService(ctx).delete(session_id)
    return Response(status_code=204)


@events.get("", response_model=EventList)
def list_events(
    ctx: CtxDep,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> EventList:
    rows, total = EventService(ctx).list_events(limit, offset)
    return EventList(items=[EventOut.model_validate(r) for r in rows], total=total)


@events.get("/occurrences", response_model=list[EventOccurrence])
def event_occurrences(ctx: CtxDep, rng: RangeDep) -> list[EventOccurrence]:
    """Events in the range with recurrences expanded in their time zone (DST-correct)."""
    linked = LinkService(ctx).grouped()
    return [
        EventOccurrence(
            event_id=ev.id,
            title=ev.title,
            start_at=s,
            end_at=e,
            all_day=ev.all_day,
            is_fixed=ev.is_fixed,
            is_recurring=bool(ev.recurrence_rule),
            location=ev.location,
            category=ev.category,
            category_id=ev.category_id,
            linked_total=counts[0],
            linked_done=counts[1],
        )  # fmt: skip
        for ev, s, e in EventService(ctx).occurrences(rng.start, rng.end)
        for counts in [LinkService.counts(linked.get(ev.id, []), ev, s)]
    ]


@events.post("", response_model=EventOut, status_code=201)
def create_event(body: EventCreate, ctx: CtxDep) -> EventOut:
    return EventOut.model_validate(EventService(ctx).create(body.model_dump()))


@events.get("/{event_id}", response_model=EventOut)
def get_event(event_id: str, ctx: CtxDep) -> EventOut:
    return EventOut.model_validate(EventService(ctx).get(event_id))


@events.patch("/{event_id}", response_model=EventOut)
def update_event(event_id: str, body: EventUpdate, ctx: CtxDep) -> EventOut:
    changes = body.model_dump(exclude_unset=True)
    for k in ("title", "start_at", "end_at", "all_day", "is_fixed", "description"):
        if k in changes and changes[k] is None:
            del changes[k]
    return EventOut.model_validate(EventService(ctx).update(event_id, changes))


@events.delete("/{event_id}", status_code=204, dependencies=[ConfirmDep])
def delete_event(
    event_id: str, ctx: CtxDep, linked_tasks: Literal["keep", "cancel"] | None = None
) -> Response:
    EventService(ctx).delete(event_id, linked_tasks)
    return Response(status_code=204)


@calendar.get("/calendar", response_model=CalendarOut)
def get_calendar(ctx: CtxDep, rng: RangeDep) -> CalendarOut:
    return CalendarOut.model_validate(CalendarService(ctx).view(rng.start, rng.end))


@calendar.get("/availability", response_model=AvailabilityOut)
def availability(
    ctx: CtxDep, rng: RangeDep, slot_minutes: Annotated[int | None, Query()] = None
) -> AvailabilityOut:
    if slot_minutes is not None and slot_minutes not in (15, 30, 60):
        from app.errors import ValidationFailed

        raise ValidationFailed("slot_minutes must be 15, 30 or 60")
    slots, slot_m = AvailabilityService(ctx).slots(rng.start, rng.end, slot_minutes)
    return AvailabilityOut(
        slot_minutes=slot_m, slots=[SlotOut(start_at=s.start, end_at=s.end) for s in slots]
    )


@calendar.post("/availability/find", response_model=FindOut)
def find_availability(body: FindIn, ctx: CtxDep) -> FindOut:
    result, slot_m = AvailabilityService(ctx).find(
        body.start, body.end, body.duration_minutes, body.slot_minutes, body.limit
    )
    if isinstance(result, ImpossibleReport):
        return FindOut(
            status="impossible", slot_minutes=slot_m,
            impossible=ImpossibleOut(**vars(result)),
        )  # fmt: skip
    return FindOut(
        status="ok", slot_minutes=slot_m,
        candidates=[SlotOut(start_at=s.start, end_at=s.end) for s in result],
    )  # fmt: skip
