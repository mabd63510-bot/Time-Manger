# PyInstaller spec (one-dir) for the Time Manger backend sidecar.
# Build: pnpm --filter @time-manger/desktop build:sidecar (see apps/desktop/README.md).
# The entry point is the unchanged backend/run.py; nothing under backend/ is modified.
from pathlib import Path

from PyInstaller.utils.hooks import collect_submodules

backend = Path(SPECPATH).resolve().parents[2] / "backend"

hidden = (
    collect_submodules("app")  # routers, services, ai, ingestion (some are imported lazily)
    + collect_submodules("alembic")
    + collect_submodules("uvicorn")
    + ["tzdata"]
)

a = Analysis(
    [str(backend / "run.py")],
    pathex=[str(backend)],
    # app/db/session.py resolves migrations from its own location: <bundle>/app/migrations.
    datas=[(str(backend / "app" / "migrations"), "app/migrations")],
    hiddenimports=hidden,
    excludes=["tkinter", "pytest", "hypothesis", "ruff", "httpx"],
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="time-manger-api",
    console=True,  # no window is shown: the shell starts it with CREATE_NO_WINDOW
    upx=False,
)
coll = COLLECT(exe, a.binaries, a.datas, name="time-manger-api", upx=False)
