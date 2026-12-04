"""Import endpoints: pasted/manual text, file upload (raw body), job status, adapter list."""

from typing import Annotated

from fastapi import APIRouter, Query, Request
from starlette.concurrency import run_in_threadpool

from app.api.deps import CtxDep, SettingsDep
from app.api.schemas import AdapterOut, AdaptersOut, ImportJobList, ImportJobOut, ImportTextIn
from app.services.ingestion import IngestionService

router = APIRouter(prefix="/imports", tags=["imports"])


@router.get("/adapters", response_model=AdaptersOut)
def list_adapters(ctx: CtxDep, settings: SettingsDep) -> AdaptersOut:
    svc = IngestionService(ctx, settings)
    return AdaptersOut(
        max_upload_bytes=settings.max_upload_bytes,
        adapters=[AdapterOut.model_validate(a) for a in svc.adapters()],
    )


@router.post("/text", response_model=ImportJobOut, status_code=201)
def import_text(body: ImportTextIn, ctx: CtxDep, settings: SettingsDep) -> ImportJobOut:
    job = IngestionService(ctx, settings).import_text(body.kind, body.text, body.title)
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
    filename: Annotated[str, Query(min_length=1, max_length=300)],
) -> ImportJobOut:
    """Upload one file as the raw request body (``Content-Type: application/octet-stream``).

    ``filename`` is only a display label and extension hint; it never becomes a path. The body
    limit is ``TM_MAX_UPLOAD_BYTES`` (default 20 MB); parsing happens in-process with page, size
    and time limits.
    """
    data = await request.body()
    job = await run_in_threadpool(IngestionService(ctx, settings).import_file, data, filename)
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
