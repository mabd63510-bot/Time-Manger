from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import CtxDep
from app.api.schemas import (
    InboxApproveIn,
    InboxApproveOut,
    InboxEdit,
    InboxKind,
    InboxList,
    InboxOut,
)
from app.services.inbox import InboxService

router = APIRouter(prefix="/inbox", tags=["inbox"])


def _out(svc: InboxService, row) -> InboxOut:  # noqa: ANN001
    return InboxOut.model_validate(svc.view(row))


@router.get("", response_model=InboxList)
def list_inbox(
    ctx: CtxDep,
    status: str | None = Query(default=None, pattern="^(pending_review|approved|rejected)$"),
    classification: InboxKind | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> InboxList:
    svc = InboxService(ctx)
    rows, total = svc.list_items(
        status=status, classification=classification, limit=limit, offset=offset
    )
    return InboxList(items=[_out(svc, r) for r in rows], total=total)


@router.get("/{item_id}", response_model=InboxOut)
def get_inbox_item(item_id: str, ctx: CtxDep) -> InboxOut:
    svc = InboxService(ctx)
    return _out(svc, svc.get(item_id))


@router.patch("/{item_id}", response_model=InboxOut)
def edit_inbox_item(item_id: str, body: InboxEdit, ctx: CtxDep) -> InboxOut:
    svc = InboxService(ctx)
    return _out(svc, svc.edit(item_id, body.classification, body.payload))


@router.post("/{item_id}/approve", response_model=InboxApproveOut)
def approve_inbox_item(
    item_id: str, ctx: CtxDep, body: InboxApproveIn | None = None
) -> InboxApproveOut:
    """Create the proposed task, event or note. This is the only path from imported text to data."""
    svc = InboxService(ctx)
    row, entity, entity_id = svc.approve(item_id, bool(body and body.allow_conflict))
    return InboxApproveOut(item=_out(svc, row), created_entity=entity, created_id=entity_id)  # type: ignore[arg-type]


@router.post("/{item_id}/reject", response_model=InboxOut)
def reject_inbox_item(item_id: str, ctx: CtxDep) -> InboxOut:
    svc = InboxService(ctx)
    return _out(svc, svc.reject(item_id))
