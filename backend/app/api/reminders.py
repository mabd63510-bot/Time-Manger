from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.api.deps import ConfirmDep, CtxDep
from app.api.schemas import (
    DueReminderList,
    DueReminderOut,
    ReminderCreate,
    ReminderList,
    ReminderOut,
    ReminderSnooze,
    ReminderUpdate,
    UtcDt,
)
from app.domain.enums import ReminderStatus, ReminderTarget
from app.services.reminders import ReminderService

router = APIRouter(prefix="/reminders", tags=["reminders"])


def _out(svc: ReminderService, rem) -> ReminderOut:  # noqa: ANN001
    return ReminderOut.model_validate(svc.view(rem))


@router.get("", response_model=ReminderList)
def list_reminders(
    ctx: CtxDep,
    target_type: ReminderTarget | None = None,
    target_id: Annotated[str | None, Query(max_length=36)] = None,
    status: ReminderStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> ReminderList:
    svc = ReminderService(ctx)
    rows, total = svc.list_reminders(
        target_type=target_type, target_id=target_id, status=status, limit=limit, offset=offset
    )
    return ReminderList(items=[_out(svc, r) for r in rows], total=total)


@router.get("/due", response_model=DueReminderList)
def due_reminders(
    ctx: CtxDep,
    until: UtcDt | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> DueReminderList:
    """Reminders due at or before ``until`` (default: now), computed deterministically."""
    horizon = until or ctx.now
    svc = ReminderService(ctx)
    items = svc.due(horizon, limit)
    return DueReminderList(
        until=horizon,
        items=[DueReminderOut.model_validate(i) for i in items],
        truncated=svc.truncated,
    )


@router.post("", response_model=ReminderOut, status_code=201)
def create_reminder(body: ReminderCreate, ctx: CtxDep) -> ReminderOut:
    svc = ReminderService(ctx)
    return _out(svc, svc.create(body.model_dump()))


@router.get("/{reminder_id}", response_model=ReminderOut)
def get_reminder(reminder_id: str, ctx: CtxDep) -> ReminderOut:
    svc = ReminderService(ctx)
    return _out(svc, svc.get(reminder_id))


@router.patch("/{reminder_id}", response_model=ReminderOut)
def update_reminder(reminder_id: str, body: ReminderUpdate, ctx: CtxDep) -> ReminderOut:
    svc = ReminderService(ctx)
    return _out(svc, svc.update(reminder_id, body.model_dump(exclude_unset=True)))


@router.post("/{reminder_id}/dismiss", response_model=ReminderOut)
def dismiss_reminder(reminder_id: str, ctx: CtxDep) -> ReminderOut:
    svc = ReminderService(ctx)
    return _out(svc, svc.dismiss(reminder_id))


@router.post("/{reminder_id}/snooze", response_model=ReminderOut)
def snooze_reminder(reminder_id: str, body: ReminderSnooze, ctx: CtxDep) -> ReminderOut:
    svc = ReminderService(ctx)
    return _out(svc, svc.snooze(reminder_id, body.minutes, body.until))


@router.delete("/{reminder_id}", status_code=204, dependencies=[ConfirmDep])
def delete_reminder(reminder_id: str, ctx: CtxDep) -> Response:
    ReminderService(ctx).delete(reminder_id)
    return Response(status_code=204)
