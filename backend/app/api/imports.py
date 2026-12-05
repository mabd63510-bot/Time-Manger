"""Import endpoints: pasted/manual text, file upload (raw body), job status, adapter list."""

from typing import Annotated
from urllib.parse import unquote

from fastapi import APIRouter, BackgroundTasks, Header, Query, Request
from starlette.concurrency import run_in_threadpool

from app.api.deps import CtxDep, SettingsDep
from app.api.schemas import (
    AdapterOut,
    AdaptersOut,
    ImportJobList,
    ImportJobOut,
    ImportTextIn,
    ImportUrlIn,
)
from app.errors import ValidationFailed
from app.services.inbox_ai import run_auto_extract
from app.services.ingestion import IngestionService


def _maybe_auto_extract(request: Request, tasks: BackgroundTasks, job_id: str) -> None:
    st = request.app.state
    if st.settings.ai_auto_extract and st.asta.enabled:  # off by default
        tasks.add_task(run_auto_extract, st, st.asta.provider, st.asta.config, job_id)


router = APIRouter(prefix="/imports", tags=["imports"])


@router.get("/adapters", response_model=AdaptersOut)
def list_adapters(ctx: CtxDep, settings: SettingsDep) -> AdaptersOut:
    svc = IngestionService(ctx, settings)
    return AdaptersOut(
        max_upload_bytes=settings.max_upload_bytes,
        adapters=[AdapterOut.model_validate(a) for a in svc.adapters()],
    )


@router.post("/text", response_model=ImportJobOut, status_code=201)
def import_text(
    body: ImportTextIn,
    ctx: CtxDep,
    settings: SettingsDep,
    request: Request,
    background: BackgroundTasks,
) -> ImportJobOut:
    job = IngestionService(ctx, settings).import_text(body.kind, body.text, body.title)
    _maybe_auto_extract(request, background, job.id)
    return ImportJobOut.model_validate(job)


@router.post("/url", response_model=ImportJobOut, status_code=201)
def import_url(
    body: ImportUrlIn,
    ctx: CtxDep,
    settings: SettingsDep,
    request: Request,
    background: BackgroundTasks,
) -> ImportJobOut:
    """Fetch one web page (https, public addresses only, 5 MB, 15 s) and import its readable
    text. The page is untrusted data: proposals wait in the AI Inbox for approval."""
    job = IngestionService(ctx, settings).import_url(body.url)
    _maybe_auto_extract(request, background, job.id)
    return ImportJobOut.model_validate(job)


@router.post(
    "/files",
    response_model=ImportJobOut,
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}
            },
        }
    },
)
async def import_file(
    request: Request,
    ctx: CtxDep,
    settings: SettingsDep,
    background: BackgroundTasks,
    x_filename: Annotated[
        str | None,
        Header(
            alias="X-Filename",
            max_length=1_000,
            description="Percent-encoded UTF-8 file name (a display label and extension hint).",
        ),
    ] = None,
    filename: Annotated[
        str | None,
        Query(
            min_length=1,
            max_length=300,
            deprecated=True,
            description="Deprecated: use the X-Filename header (file names must not be in URLs).",
        ),
    ] = None,
) -> ImportJobOut:
    """Upload one file as the raw request body (``Content-Type: application/octet-stream``).

    The file name goes in the ``X-Filename`` header, percent-encoded (the ``filename`` query
    parameter still works for one release but is deprecated, because URLs end up in logs and
    browser history). It is only a display label and extension hint; it never becomes a path. The
    body limit is ``TM_MAX_UPLOAD_BYTES`` (default 20 MB); binary formats are parsed in a child
    process with time and memory limits, one import at a time.
    """
    name = filename
    if x_filename is not None:
        try:
            name = unquote(x_filename, encoding="utf-8", errors="strict")
        except UnicodeDecodeError as exc:
            raise ValidationFailed("X-Filename is not valid percent-encoded UTF-8.") from exc
    if not name or len(name) > 300:
        raise ValidationFailed(
            "A file name is required (X-Filename header, at most 300 characters)."
        )
    data = await request.body()
    svc = IngestionService(ctx, settings, request.app.state.asta.stt)
    job = await run_in_threadpool(svc.import_file, data, name)
    _maybe_auto_extract(request, background, job.id)
    return ImportJobOut.model_validate(job)


@router.get("", response_model=ImportJobList)
def list_jobs(
    ctx: CtxDep,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> ImportJobList:
    rows, total = IngestionService(ctx, settings).list_jobs(limit, offset)
    return ImportJobList(items=[ImportJobOut.model_validate(r) for r in rows], total=total)


@router.get("/{job_id}", response_model=ImportJobOut)
def get_job(job_id: str, ctx: CtxDep, settings: SettingsDep) -> ImportJobOut:
    return ImportJobOut.model_validate(IngestionService(ctx, settings).get_job(job_id))
