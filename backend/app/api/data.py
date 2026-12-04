"""Export, backup, restore and delete-all. Every endpoint keeps the global token/Host guards."""

from fastapi import APIRouter, Request, Response

from app.api.deps import CtxDep, SettingsDep
from app.api.schemas import (
    BackupList,
    BackupOut,
    DeleteAllIn,
    DeleteAllOut,
    RestoreIn,
    RestoreOut,
)
from app.services.data import DataContext, DataService

router = APIRouter(prefix="/data", tags=["data"])


def _svc(request: Request, ctx: CtxDep, settings: SettingsDep) -> DataService:
    st = request.app.state
    return DataService(ctx, DataContext(settings, st.engine, st))


@router.get(
    "/export",
    response_class=Response,
    responses={200: {"content": {"application/zip": {}}, "description": "JSON zip of all data"}},
)
def export_data(request: Request, ctx: CtxDep, settings: SettingsDep) -> Response:
    """All user data as a zip of JSON files plus a manifest. Contains no token or secret."""
    body, filename = _svc(request, ctx, settings).export_zip()
    return Response(
        body,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/backups", response_model=BackupList)
def list_backups(request: Request, ctx: CtxDep, settings: SettingsDep) -> BackupList:
    svc = _svc(request, ctx, settings)
    return BackupList(items=[BackupOut.model_validate(b) for b in svc.list_backups()])


@router.post("/backups", response_model=BackupOut, status_code=201)
def create_backup(request: Request, ctx: CtxDep, settings: SettingsDep) -> BackupOut:
    """Online SQLite backup into ``<data dir>/backups/``; never overwrites an earlier backup."""
    return BackupOut.model_validate(_svc(request, ctx, settings).create_backup())


@router.post("/restore", response_model=RestoreOut)
def restore_backup(
    body: RestoreIn, request: Request, ctx: CtxDep, settings: SettingsDep
) -> RestoreOut:
    """Replace all data with a backup. Needs ``confirm: true``; a safety backup is taken first."""
    result = _svc(request, ctx, settings).restore(body.backup_name, body.confirm)
    return RestoreOut.model_validate(result)


@router.post("/delete-all", response_model=DeleteAllOut)
def delete_all_data(
    body: DeleteAllIn, request: Request, ctx: CtxDep, settings: SettingsDep
) -> DeleteAllOut:
    """Irreversibly delete every record. Needs ``confirm_phrase`` = ``DELETE ALL MY DATA``."""
    result = _svc(request, ctx, settings).delete_all(body.confirm_phrase, body.delete_backups)
    return DeleteAllOut.model_validate(result)
