"""User data management: export, backup, restore and delete-all (Phase 13, non-UI).

No secret is ever part of an export or a backup: the session token lives only in its own file
outside the database, and integration credentials are kept in the OS keychain by reference.
"""

import contextlib
import io
import json
import logging
import re
import shutil
import sqlite3
import tempfile
import time
import zipfile
from collections.abc import Iterator
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, delete, func, select, text
from sqlalchemy.orm import Session

from app import __version__
from app.clock import Clock
from app.config import Settings
from app.db.models import Base, Workspace
from app.db.session import head_revision, run_migrations
from app.domain.enums import Actor
from app.errors import ConfirmationRequired, Conflict, NotFound, ValidationFailed
from app.security.secrets import SecretStoreUnavailable, add_tombstones
from app.services.base import BaseService, Ctx
from app.services.feed_secrets import (
    delete_feed_secret,
    feed_pairs,
    hash_key_name,
    index_name,
    reconcile_feed_secrets,
)
from app.services.preferences import ensure_workspace

log = logging.getLogger("time_manger")

DELETE_PHRASE = "DELETE ALL MY DATA"
# Always match with ``fullmatch``: ``$`` would also accept a trailing newline.
BACKUP_NAME = re.compile(
    r"(?P<kind>backup|pre-restore)-(?P<ts>\d{8}T\d{6}Z)(?:-(?P<n>\d{1,3}))?-(?P<rev>[a-z0-9_]{1,64})\.db"
)
FTS_TABLES = ("notes_fts", "documents_fts", "ai_memory_fts")
# Tables without ``workspace_id`` (a single-user database): exported and deleted whole.
GLOBAL_TABLES = frozenset({"ai_memory_items"})
# Derived data that is rebuilt instead of exported (embeddings can be re-computed).
EXPORT_SKIP_COLUMNS = {"ai_memory_items": frozenset({"embedding"})}
EXPORT_FORMAT = 1
COMPACT_ATTEMPTS = 3


@lru_cache(maxsize=1)
def _expected_schema(revision: str) -> frozenset[tuple[Any, ...]]:
    """``sqlite_master`` of a freshly migrated database (what a valid backup must look like)."""
    from app.db.session import make_engine

    with tempfile.TemporaryDirectory(prefix="tm-schema-") as tmp:
        engine = make_engine(Path(tmp) / "schema.db")
        try:
            run_migrations(engine)
            with engine.connect() as conn:
                return _schema_of(conn.connection.driver_connection)  # type: ignore[arg-type]
        finally:
            engine.dispose()


def _schema_of(con: sqlite3.Connection) -> frozenset[tuple[Any, ...]]:
    """A structural signature of the schema: tables (columns, foreign keys, indexes), plus the
    normalized SQL of triggers, views and virtual tables (a backup must not smuggle in extra
    ones). Raw table SQL is not compared: Alembic's batch rebuilds order constraints differently
    between runs. SQLite's internal ``sqlite_*`` objects are ignored."""
    sig: set[tuple[Any, ...]] = set()
    rows = con.execute(
        "SELECT type, name, tbl_name, COALESCE(sql, '') FROM sqlite_master "
        "WHERE substr(name, 1, 7) != 'sqlite_'"
    ).fetchall()
    for kind, name, tbl, sql in rows:
        norm = " ".join(sql.split())
        if kind in ("trigger", "view") or (
            kind == "table" and norm.upper().startswith("CREATE VIRTUAL")
        ):
            sig.add((kind, name, tbl, norm))
        elif kind == "table":
            quoted = '"' + name.replace('"', '""') + '"'
            cols = con.execute(f"PRAGMA table_xinfo({quoted})").fetchall()  # noqa: S608
            sig.add(("table", name, tuple(tuple(c) for c in cols)))
            fks = con.execute(f"PRAGMA foreign_key_list({quoted})").fetchall()
            sig.add(("fks", name, tuple(sorted(tuple(f[2:]) for f in fks))))
            idx: list[tuple[Any, ...]] = []
            for _, iname, unique, origin, partial in con.execute(f"PRAGMA index_list({quoted})"):
                qi = '"' + iname.replace('"', '""') + '"'
                keys = tuple(r[2] for r in con.execute(f"PRAGMA index_xinfo({qi})") if r[5])
                idx.append((iname if origin == "c" else "", unique, origin, partial, keys))
            sig.add(("indexes", name, tuple(sorted(idx))))
    return frozenset(sig)


def _compact_once(db_path: Path) -> bool:
    """Checkpoint + VACUUM on a private connection; True if the WAL was fully folded back."""
    with closing(sqlite3.connect(db_path, timeout=10, isolation_level=None)) as con:
        con.execute("PRAGMA secure_delete=ON")
        busy = con.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0]
        con.execute("VACUUM")  # drop freed pages so no text lingers in the file
        busy2 = con.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0]
    return busy == 0 and busy2 == 0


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
        m = BACKUP_NAME.fullmatch(path.name)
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
        if not BACKUP_NAME.fullmatch(name):
            raise ValidationFailed("Not a valid backup name.")
        path = (self.backups_dir / name).resolve()
        if path.parent != self.backups_dir.resolve() or not path.is_file():
            raise NotFound("Backup not found")
        return path

    @staticmethod
    def _inspect(copy: Path, name_rev: str) -> tuple[str, int]:
        """(schema version, workspace count) of a private copy of a backup, opened read-only.

        The structural signature is compared FIRST, using only ``sqlite_master`` and PRAGMAs; no
        data query (version, workspace count) runs against a schema that is not the expected one.
        """
        try:
            with closing(sqlite3.connect(f"file:{copy.as_posix()}?mode=ro", uri=True)) as con:
                con.execute("PRAGMA trusted_schema=OFF")
                schema = _schema_of(con)
                if schema != _expected_schema(head_revision()):
                    if name_rev != head_revision():  # an older backup: report its version
                        return name_rev, 0
                    raise Conflict(
                        "The backup's database structure does not match this app.",
                        code="backup_schema_mismatch",
                    )
                if con.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                    raise Conflict("The backup failed its integrity check.", code="backup_corrupt")
                row = con.execute("SELECT version_num FROM alembic_version").fetchone()
                version = row[0] if row else ""
                workspaces = con.execute("SELECT count(*) FROM workspaces").fetchone()[0]
        except sqlite3.Error as exc:
            raise Conflict("The file is not a valid backup.", code="backup_corrupt") from exc
        return version, int(workspaces)

    @contextlib.contextmanager
    def _maintenance(self) -> Iterator[None]:
        """Hold the shared maintenance lock: the feed poller skips its pass meanwhile, and an
        in-flight poll stops after its current feed (``maintenance_requested``)."""
        st = self.dc.app_state
        lock = getattr(st, "maintenance_lock", None)
        if lock is None:
            yield
            return
        requested = getattr(st, "maintenance_requested", None)
        if requested is not None:
            requested.set()
        lock.acquire()
        try:
            yield
        finally:
            lock.release()
            if requested is not None:
                requested.clear()

    def restore(self, name: str, confirm: bool) -> dict[str, Any]:
        if not confirm:
            raise ConfirmationRequired("Restoring replaces all current data; set confirm to true.")
        with self._maintenance():
            before = feed_pairs(self.s)
            result = self._restore(name, confirm)
            # Feed addresses live in the keychain, not in the backup: drop the ones whose feed
            # is not in the restored database.
            secrets = getattr(self.dc.app_state, "secrets", None)
            if secrets is not None:
                fresh = self._fresh_ctx()
                try:
                    reconcile_feed_secrets(
                        fresh.s, secrets, self.dc.settings.secret_tombstone_path, extra=before
                    )
                finally:
                    fresh.s.close()
            return result

    def _restore(self, name: str, confirm: bool) -> dict[str, Any]:
        if not confirm:
            raise ConfirmationRequired("Restoring replaces all current data; set confirm to true.")
        path = self._backup_path(name)
        # One private copy (inside the data dir, owner-only) is inspected and restored from, so the
        # file that was checked is the file that is restored (no swap between check and use).
        with tempfile.TemporaryDirectory(prefix=".restore-", dir=self.dc.settings.data_dir) as tmp:
            copy = Path(tmp) / "backup.db"
            try:
                shutil.copyfile(path, copy)
                copy.chmod(0o600)
            except OSError as exc:
                raise Conflict("The backup could not be read.", code="backup_corrupt") from exc
            m = BACKUP_NAME.fullmatch(name)
            assert m is not None  # _backup_path validated the name
            return self._restore_from(copy, name, m["rev"])

    def _restore_from(self, copy: Path, name: str, name_rev: str) -> dict[str, Any]:
        version, workspaces = self._inspect(copy, name_rev)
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
                closing(sqlite3.connect(f"file:{copy.as_posix()}?mode=ro", uri=True)) as src,
                closing(sqlite3.connect(self.dc.settings.db_path, timeout=30)) as dst,
            ):
                src.execute("PRAGMA trusted_schema=OFF")
                dst.execute("PRAGMA trusted_schema=OFF")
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
        with self._maintenance():
            return self._delete_all(delete_backups)

    def _remove_keychain_entries(self) -> int:
        """Delete every feed address, index and fingerprint key; returns how many names could not
        be deleted (they are tombstoned and retried at the next start)."""
        secrets = getattr(self.dc.app_state, "secrets", None)
        if secrets is None:
            return 0
        tomb = self.dc.settings.secret_tombstone_path
        pairs = feed_pairs(self.s)
        workspaces = {w for w, _ in pairs} | set(self.s.scalars(select(Workspace.id)))
        failed: list[str] = []
        for ws, feed_id in pairs:
            if not delete_feed_secret(secrets, ws, feed_id, tomb):
                failed.append(feed_id)
        for ws in workspaces:
            for name in (index_name(ws), hash_key_name(ws)):
                try:
                    secrets.delete(name)
                except SecretStoreUnavailable:
                    failed.append(name)
                    add_tombstones(tomb, [name])
        return len(failed)

    def _delete_all(self, delete_backups: bool) -> dict[str, Any]:
        counts: dict[str, int] = {}
        secrets_not_removed = self._remove_keychain_entries()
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
        compaction = self._compact()
        removed = kept = 0
        if self.backups_dir.is_dir():
            for p in self.backups_dir.iterdir():
                m = BACKUP_NAME.fullmatch(p.name)
                if m is None or not p.is_file():
                    continue
                # A pre-restore safety copy holds the user's previous data: always removed.
                if delete_backups or m["kind"] == "pre-restore":
                    p.unlink(missing_ok=True)
                    removed += 1
                else:
                    kept += 1
        new_ctx = self._fresh_ctx()
        DataService(new_ctx, self.dc).record_event(
            "delete_all",
            {
                "rows_deleted": sum(counts.values()),
                "backups_deleted": removed,
                "backups_kept": kept,
                "compaction": compaction,
            },
        )
        return {
            "deleted_rows": counts,
            "backups_deleted": removed,
            "backups_kept": kept,
            "compaction": compaction,
            "secrets_not_removed": secrets_not_removed,
        }

    def _compact(self) -> str:
        """Fold the WAL into the main file and VACUUM it, retrying; ``complete`` or ``incomplete``.

        The pooled connections are closed first so no reader keeps the WAL from truncating. A
        failure never undoes the deletion, but it is reported instead of claiming success.
        """
        self.dc.engine.dispose()
        for attempt in range(COMPACT_ATTEMPTS):
            try:
                if _compact_once(self.dc.settings.db_path):
                    return "complete"
            except (sqlite3.Error, OSError):
                log.warning("Compaction after delete-all failed (attempt %d)", attempt + 1)
            time.sleep(0.2 * (attempt + 1))
        return "incomplete"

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
