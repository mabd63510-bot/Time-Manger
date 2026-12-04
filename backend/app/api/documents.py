from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.api.deps import ConfirmDep, CtxDep
from app.api.schemas import DocumentDetail, DocumentList, DocumentOut
from app.services.documents import DocumentService

router = APIRouter(prefix="/documents", tags=["documents"])


@router.get("", response_model=DocumentList)
def list_documents(
    ctx: CtxDep,
    q: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> DocumentList:
    """``q`` runs an FTS5 prefix search over file names and extracted text (Hebrew works)."""
    rows, total = DocumentService(ctx).list_docs(q, limit, offset)
    items = []
    for doc, snippet in rows:
        out = DocumentOut.model_validate(doc)
        out.snippet = snippet
        items.append(out)
    return DocumentList(items=items, total=total)


@router.get("/{doc_id}", response_model=DocumentDetail)
def get_document(doc_id: str, ctx: CtxDep) -> DocumentDetail:
    return DocumentDetail.model_validate(DocumentService(ctx).get(doc_id))


@router.delete("/{doc_id}", status_code=204, dependencies=[ConfirmDep])
def delete_document(doc_id: str, ctx: CtxDep) -> Response:
    DocumentService(ctx).delete(doc_id)
    return Response(status_code=204)
