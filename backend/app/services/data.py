"""User data management: export, backup, restore and delete-all (Phase 13, non-UI).

No secret is ever part of an export or a backup: the session token lives only in its own file
outside the database, and integration credentials are kept in the OS keychain by reference.
"""

import io
import json
import logging
import re
import sqlite3
import zipfile
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, delete, func, select, text
from sqlalchemy.orm import Session

from app import __version__
from app.clock import Clock
from app.config import Settings
from app.db.models import Base
from app.db.session import head_revision, run_migrations
from app.domain.enums import Actor
from app.errors import ConfirmationRequired, Conflict, NotFound, ValidationFailed
from app.services.base import BaseService, Ctx
from app.services.preferences import ensure_workspace

log = logging.getLogger("time_manger")

DELETE_PHRASE = "DELETE ALL MY DATA"
BACKUP_NAME = re.compile(
    r"^(?P<kind>backup|pre-restore)-(?P<ts>\d{8}T\d{6}Z)(?:-(?P<n>\d{1,3}))?-(?P<rev>[a-z0-9_]{1,64})\.db$"
)
FTS_TABLES = ("notes_fts", "documents_fts", "ai_memory_fts")
# Tables without ``workspace_id`` (a single-user database): exported and deleted whole.
GLOBAL_TABLES = frozenset({"ai_memory_items"})
# Derived data that is rebuilt instead of exported (embeddings can be re-computed).
EXPORT_SKIP_COLUMNS = {"ai_memory_items": frozenset({"embedding"})}
EXPORT_FORMAT = 1


def _jsonable(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat().replace("+00:00", "Z")
    raise TypeError(f"not serializable: {type(value).__name__}")


@dataclass
class DataContext:
    """What the data service needs beyond a request context."""

    settings: Settings
    engine: Engine
    app_state: Any  # FastAPI ``app.state``: ``workspace_id`` is refreshed after restore/delete


class DataService(BaseService):
    def __init__(self, ctx: Ctx, dc: DataContext) -> None:
        super().__init__(ctx)
        self.dc = dc

    # ---- export --------------------------------------------------------------------------
    def export_zip(self) -> tuple[bytes, str]:
        ws = self.ctx.workspace_id
        buf = io.BytesIO()
        counts: dict[str, int] = {}
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for table in Base.metadata.sorted_tables:
                skip = EXPORT_SKIP_COLUMNS.get(table.name, frozenset())
                cols = [c for c in table.c if c.name not in skip]
                if "workspace_id" in table.c:
                    q = select(*cols).where(table.c.workspace_id == ws)
                elif table.name in GLOBAL_TABLES:
                    q = select(*cols)
                else:  # the workspace row itself
                    q = select(*cols).where(table.c.id == ws)
                rows = [dict(r._mapping) for r in self.s.execute(q)]
                counts[table.name] = len(rows)
                payload = json.dumps(rows, default=_jsonable, ensure_ascii=False, indent=1)
                zf.writestr(f"data/{table.name}.json", payload)
            manifest = {
                "format": EXPORT_FORMAT,
                "app": "Time Manger",
                "app_version": __version__,
                "schema_version": head_revision(),
                "exported_at": _jsonable(self.ctx.now),
                "tables": counts,
                "excluded": ["session token", "credentials (OS keychain)", "search indexes"],
            }
            zf.writestr("manifest.json", json.dumps(manifest, indent=1))
        self.record(
            "export", "workspace", ws, None, {"tables": len(counts), "rows": sum(counts.values())}
        )
        self.s.commit()
        stamp = self.ctx.now.strftime("%Y%m%dT%H%M%SZ")
        return buf.getvalue(), f"time-manger-export-{stamp}.zip"

    # ---- backups -------------------------------------------------------------------------
    @property
    def backups_dir(self) -> Path:
        return self.dc.settings.backups_dir

    def _prepare_dir(self) -> Path:
        d = self.backups_dir
        d.mkdir(parents=True, exist_ok=True)
        return d

    def _unique_name(self, kind: str, rev: str) -> str:
        stamp = self.ctx.now.strftime("%Y%m%dT%H%M%SZ")
        d = self._prepare_dir()
        name = f"{kind}-{stamp}-{rev}.db"
        n = 1
        while (d / name).exists():
            n += 1
            name = f"{kind}-{stamp}-{n}-{rev}.db"
        return name

    def _live_revision(self) -> str:
        return str(self.s.execute(text("SELECT version_num FROM alembic_version")).scalar() or "")

    def _backup_file(self, kind: str) -> Path:
        """Copy the live database with SQLite's online backup API (consistent, WAL-safe)."""
        rev = self._live_revision()
        path = self._prepare_dir() / self._unique_name(kind, rev)
        try:
            with (
                closing(sqlite3.connect(self.dc.settings.db_path, timeout=10)) as src,
                closing(sqlite3.connect(path)) as dst,
            ):
                src.backup(dst)
                dst.execute("PRAGMA journal_mode=DELETE")  # one self-contained file
            path.chmod(0o600)
        except (sqlite3.Error, OSError) as exc:
            path.unlink(missing_ok=True)
            log.error("Backup failed: %s", type(exc).__name__)
            raise Conflict("The backup could not be created.", code="backup_failed") from exc
        return path

    def _describe(self, path: Path) -> dict[str, Any] | None:
        m = BACKUP_NAME.match(path.name)
        if m is None or not path.is_file():
            return None
        st = path.stat()
        return {
            "name": path.name,
            "kind": m["kind"],
            "schema_version": m["rev"],
            "size_bytes": st.st_size,
            "created_at": datetime.fromtimestamp(st.st_mtime, tz=self.ctx.now.tzinfo),
        }

    def create_backup(self) -> dict[str, Any]:
        path = self._backup_file("backup")
        info = self._describe(path)
        assert info is not None
        self.record(
            "backup", "workspace", self.ctx.workspace_id, None,
            {"size_bytes": info["size_bytes"], "schema_version": info["schema_version"]},
        )  # fmt: skip
        self.s.commit()
        return info

    def list_backups(self) -> list[dict[str, Any]]:
        d = self.backups_dir
        if not d.is_dir():
            return []
        out = [i for p in d.iterdir() if (i := self._describe(p)) is not None]
        return sorted(out, key=lambda i: (i["created_at"], i["name"]), reverse=True)

    def _backup_path(self, name: str) -> Path:
        if not BACKUP_NAME.match(name):
            raise ValidationFailed("Not a valid backup name.")
        path = (self.backups_dir / name).resolve()
        if path.parent != self.backups_dir.resolve() or not path.is_file():
            raise NotFound("Backup not found")
        return path

    @staticmethod
    def _inspect(path: Path) -> tuple[str, int]:
        """(schema version, workspace count) of a backup, opened read-only."""
        try:
            with closing(sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)) as con:
                con.execute("PRAGMA trusted_schema=OFF")
                if con.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                    raise Conflict("The backup failed its integrity check.", code="backup_corrupt")
                row = con.execute("SELECT version_num FROM alembic_version").fetchone()
                workspaces = con.execute("SELECT count(*) FROM workspaces").fetchone()[0]
        except sqlite3.Error as exc:
            raise Conflict("The file is not a valid backup.", code="backup_corrupt") from exc
        return (row[0] if row else ""), int(workspaces)

    def restore(self, name: str, confirm: bool) -> dict[str, Any]:
        if not confirm:
            raise ConfirmationRequired("Restoring replaces all current data; set confirm to true.")
        path = self._backup_path(name)
        version, workspaces = self._inspect(path)
        current = head_revision()
        if version != current:
            raise Conflict(
                "The backup was made with a different schema version.",
                code="schema_version_mismatch",
                details={"backup_schema_version": version, "current_schema_version": current},
            )
        if workspaces < 1:
            raise Conflict("The backup contains no workspace.", code="backup_corrupt")
        safety = self._backup_file("pre-restore")  # always keep a way back
        self.s.close()
        self.dc.engine.dispose()
        try:
            with (
                closing(sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)) as src,
                closing(sqlite3.connect(self.dc.settings.db_path, timeout=30)) as dst,
            ):
                src.backup(dst)
                dst.execute("PRAGMA journal_mode=WAL")
        except sqlite3.Error as exc:
            log.error("Restore failed: %s", type(exc).__name__)
            raise Conflict(
                "The restore failed; your data is unchanged.", code="restore_failed"
            ) from exc
        run_migrations(self.dc.engine)  # no-op for the same version; keeps the invariant explicit
        new_ctx = self._fresh_ctx()
        DataService(new_ctx, self.dc).record_event(
            "restore", {"restored": name, "safety_backup": safety.name}
        )
        return {"restored": name, "safety_backup": safety.name, "schema_version": version}

    # ---- delete all ----------------------------------------------------------------------
    def delete_all(self, phrase: str, delete_backups: bool) -> dict[str, Any]:
        if phrase != DELETE_PHRASE:
            raise ConfirmationRequired(f'Type "{DELETE_PHRASE}" exactly to delete all data.')
        counts: dict[str, int] = {}
        for table in Base.metadata.sorted_tables:
            counts[table.name] = self.s.scalar(select(func.count()).select_from(table)) or 0
        self.s.close()
        with self.dc.engine.begin() as conn:
            for table in reversed(Base.metadata.sorted_tables):
                conn.execute(delete(table))
            for fts in FTS_TABLES:
                conn.execute(text(f"DELETE FROM {fts}"))  # noqa: S608 - fixed names
                # Deleted rows can linger in FTS5 segments: rebuild the (now empty) index and
                # merge, so no removed text stays readable in the database file.
                for command in ("rebuild", "optimize"):
                    conn.execute(text(f"INSERT INTO {fts}({fts}) VALUES('{command}')"))  # noqa: S608
        with self.dc.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            try:
                conn.exec_driver_sql("PRAGMA wal_checkpoint(TRUNCATE)")
                conn.exec_driver_sql("VACUUM")  # drop freed pages so no text lingers in the file
                conn.exec_driver_sql("PRAGMA wal_checkpoint(TRUNCATE)")
            except Exception:  # noqa: BLE001 - housekeeping must not undo the deletion
                log.warning("VACUUM after delete-all failed")
        removed = 0
        if delete_backups and self.backups_dir.is_dir():
            for p in self.backups_dir.iterdir():
                if BACKUP_NAME.match(p.name) and p.is_file():
                    p.unlink(missing_ok=True)
                    removed += 1
        new_ctx = self._fresh_ctx()
        DataService(new_ctx, self.dc).record_event(
            "delete_all", {"rows_deleted": sum(counts.values()), "backups_deleted": removed}
        )
        return {"deleted_rows": counts, "backups_deleted": removed}

    # ---- helpers -------------------------------------------------------------------------
    def _fresh_ctx(self) -> Ctx:
        """A context on the new database state (the workspace id changes after a reset)."""
        clock: Clock = self.ctx.clock
        session = Session(self.dc.engine, expire_on_commit=False)
        ws_id = ensure_workspace(session, clock)
        self.dc.app_state.workspace_id = ws_id
        return Ctx(session, ws_id, clock, actor=Actor.USER)

    def record_event(self, op: str, after: dict[str, Any]) -> None:
        self.record(op, "workspace", self.ctx.workspace_id, None, after)
        self.s.commit()
        self.s.close()
