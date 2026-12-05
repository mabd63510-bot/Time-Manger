from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.api.deps import ConfirmDep, CtxDep
from app.api.schemas import (
    CountItem,
    NoteCreate,
    NoteList,
    NoteListItem,
    NoteOut,
    NoteUpdate,
)
from app.services.notes import NoteService

router = APIRouter(prefix="/notes", tags=["notes"])


@router.get("", response_model=NoteList)
def list_notes(
    ctx: CtxDep,
    q: Annotated[str | None, Query(max_length=200)] = None,
    folder: Annotated[str | None, Query(max_length=200)] = None,
    tag: Annotated[str | None, Query(max_length=40)] = None,
    pinned: bool | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> NoteList:
    rows = NoteService(ctx).search(
        q=q, folder=folder, tag=tag, pinned=pinned, limit=limit, offset=offset
    )
    return NoteList(
        items=[
            NoteListItem(
                id=n.id,
                title=n.title,
                folder=n.folder,
                tags=n.tags,
                pinned=n.pinned,
                source_item_id=n.source_item_id,
                excerpt=excerpt,
                updated_at=n.updated_at,
            )  # fmt: skip
            for n, excerpt in rows
        ]
    )


@router.get("/folders", response_model=list[CountItem])
def folders(ctx: CtxDep) -> list[CountItem]:
    return [CountItem(name=n, count=c) for n, c in NoteService(ctx).folders()]


@router.get("/tags", response_model=list[CountItem])
def tags(ctx: CtxDep) -> list[CountItem]:
    return [CountItem(name=n, count=c) for n, c in NoteService(ctx).tags()]


@router.post("", response_model=NoteOut, status_code=201)
def create_note(body: NoteCreate, ctx: CtxDep) -> NoteOut:
    return NoteOut.model_validate(NoteService(ctx).create(body.model_dump()))


@router.get("/{note_id}", response_model=NoteOut)
def get_note(note_id: str, ctx: CtxDep) -> NoteOut:
    return NoteOut.model_validate(NoteService(ctx).get(note_id))


@router.patch("/{note_id}", response_model=NoteOut)
def update_note(note_id: str, body: NoteUpdate, ctx: CtxDep) -> NoteOut:
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    return NoteOut.model_validate(NoteService(ctx).update(note_id, changes))


@router.delete("/{note_id}", status_code=204, dependencies=[ConfirmDep])
def delete_note(note_id: str, ctx: CtxDep) -> Response:
    NoteService(ctx).delete(note_id)
    return Response(status_code=204)
