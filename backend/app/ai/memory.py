# ruff: noqa: S608, E501  (SQL interpolates only constants and "?" placeholders)
"""Retrieval memory (ADR-0010, R-160..R-166).

Hybrid retrieval: SQLite FTS5 keyword search (bm25) plus optional multilingual embeddings
(bge-m3 through the provider) stored as float32 blobs and ranked by brute-force cosine similarity
(no sqlite-vec). Results are fused with reciprocal-rank fusion and cut to a token budget, so the
whole history never reaches the model (R-165). Items can be inspected, edited, exported and
deleted (R-166). Everything degrades to keyword-only when no embedder is configured or it fails.

The store owns two tables, ``ai_memory_items`` and ``ai_memory_fts``, created by ``ensure_schema``
(the coordinator should ship them as an Alembic migration). Pass a connection opened with
``check_same_thread=False``; calls are serialized by an internal lock.
"""

from __future__ import annotations

import contextlib
import json
import math
import re
import sqlite3
import threading
import uuid
from array import array
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, Literal, Protocol, get_args

from pydantic import BaseModel, Field

MemoryKind = Literal[
    "conversation", "preference", "document_knowledge", "duration_history", "pattern"
]
MemoryOrigin = Literal["user", "asta", "imported"]
MAX_TEXT = 2000
MAX_METADATA_BYTES = 4096
RRF_K = 60

Embedder = Callable[[list[str]], list[list[float]]]


class MemoryItem(BaseModel):
    id: str
    kind: MemoryKind
    text: str = Field(max_length=MAX_TEXT)
    source: str | None = None
    origin: MemoryOrigin = "user"
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: str
    updated_at: str
    has_embedding: bool = False


class MemoryStore(Protocol):
    """Interface the rest of the app (and the ASTA tools) depends on."""

    def add(
        self,
        *,
        kind: str,
        text: str,
        source: str | None = None,
        origin: str = "user",
        metadata: dict[str, Any] | None = None,
    ) -> MemoryItem: ...

    def get(self, memory_id: str) -> MemoryItem | None: ...

    def list(
        self, *, kind: str | None = None, limit: int = 100, offset: int = 0
    ) -> list[MemoryItem]: ...

    def update(
        self, memory_id: str, *, text: str | None = None, metadata: dict[str, Any] | None = None
    ) -> MemoryItem | None: ...

    def delete(self, memory_id: str) -> bool: ...

    def delete_all(self, *, kind: str | None = None) -> int: ...

    def count(self, *, kind: str | None = None) -> int: ...

    def export(self, *, fmt: Literal["json", "markdown"] = "json") -> str: ...

    def search(
        self, query: str, *, k: int = 5, token_budget: int = 600, kinds: list[str] | None = None
    ) -> list[MemoryItem]: ...


def _check_metadata(metadata: dict[str, Any] | None) -> None:
    if metadata is not None and len(json.dumps(metadata).encode()) > MAX_METADATA_BYTES:
        raise ValueError(f"Memory metadata must be at most {MAX_METADATA_BYTES} bytes.")


def estimate_tokens(text: str) -> int:
    """Conservative estimate (about 3 chars per token) so Hebrew/Arabic never overflow a budget."""
    return math.ceil(len(text) / 3) + 1


def _now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _normalize(vec: list[float]) -> list[float]:
    n = math.sqrt(sum(x * x for x in vec))
    return [x / n for x in vec] if n else vec


def pack_vector(vec: list[float]) -> bytes:
    return array("f", _normalize(vec)).tobytes()


def unpack_vector(blob: bytes) -> list[float]:
    a = array("f")
    a.frombytes(blob)
    return list(a)


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=True))


def fts_query(query: str) -> str | None:
    toks = re.findall(r"\w+", query, re.UNICODE)[:12]
    if not toks:
        return None
    return " OR ".join(f'"{t}"*' if len(t) >= 3 else f'"{t}"' for t in toks)


_SCHEMA = """
CREATE TABLE IF NOT EXISTS ai_memory_items (
    rowid INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    source TEXT,
    origin TEXT NOT NULL DEFAULT 'user',
    metadata TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    embedding BLOB,
    embedding_model TEXT,
    embedding_dim INTEGER
);
CREATE INDEX IF NOT EXISTS ix_ai_memory_kind ON ai_memory_items(kind);
CREATE VIRTUAL TABLE IF NOT EXISTS ai_memory_fts USING fts5(
    text, tokenize = 'unicode61 remove_diacritics 2'
);
"""
# FTS5 keeps deleted tokens in segments until merged; secure-delete overwrites them.
FTS_SECURE_DELETE = "INSERT INTO ai_memory_fts(ai_memory_fts, rank) VALUES('secure-delete', 1)"
_COLS = "rowid, id, kind, text, source, origin, metadata, created_at, updated_at, embedding_dim"


class SqliteMemoryStore:
    def __init__(
        self,
        conn: sqlite3.Connection,
        *,
        embedder: Embedder | None = None,
        embedding_model: str = "bge-m3",
        min_similarity: float = 0.3,
        create_schema: bool = True,
    ) -> None:
        self._conn = conn
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA secure_delete=ON")  # deleted text must not linger in pages
        self._lock = threading.RLock()
        self._embedder = embedder
        self._model = embedding_model
        self._min_sim = min_similarity
        if create_schema:  # the app uses the Alembic migration and passes False
            self.ensure_schema()

    def ensure_schema(self) -> None:
        with self._lock:
            self._conn.executescript(_SCHEMA)
            self._conn.execute(FTS_SECURE_DELETE)
            self._conn.commit()

    # -- helpers ------------------------------------------------------------------------------
    @staticmethod
    def _item(r: sqlite3.Row) -> MemoryItem:
        return MemoryItem(
            id=r["id"],
            kind=r["kind"],
            text=r["text"],
            source=r["source"],
            origin=r["origin"],
            metadata=json.loads(r["metadata"] or "{}"),
            created_at=r["created_at"],
            updated_at=r["updated_at"],
            has_embedding=bool(r["embedding_dim"]),
        )

    def _embed_one(self, text: str) -> list[float] | None:
        if self._embedder is None:
            return None
        try:
            out = self._embedder([text])
            return out[0] if out and out[0] else None
        except Exception:  # noqa: BLE001  (embeddings are optional; keyword search still works)
            return None

    # -- CRUD ---------------------------------------------------------------------------------
    def add(
        self,
        *,
        kind: str,
        text: str,
        source: str | None = None,
        origin: str = "user",
        metadata: dict[str, Any] | None = None,
    ) -> MemoryItem:
        text = text.strip()
        if not text or len(text) > MAX_TEXT:
            raise ValueError(f"Memory text must be 1..{MAX_TEXT} characters.")
        if kind not in get_args(MemoryKind):
            raise ValueError("Unknown memory kind.")
        if origin not in ("user", "asta", "imported"):
            raise ValueError("Unknown memory origin.")
        _check_metadata(metadata)
        vec = self._embed_one(text)  # outside the DB lock: it is a network call
        now = _now()
        mid = str(uuid.uuid4())
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO ai_memory_items (id, kind, text, source, origin, metadata, created_at,"
                " updated_at, embedding, embedding_model, embedding_dim) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (
                    mid,
                    kind,
                    text,
                    source,
                    origin,
                    json.dumps(metadata or {}),
                    now,
                    now,
                    pack_vector(vec) if vec else None,
                    self._model if vec else None,
                    len(vec) if vec else None,
                ),
            )
            self._conn.execute(
                "INSERT INTO ai_memory_fts (rowid, text) VALUES (?, ?)", (cur.lastrowid, text)
            )
            self._conn.commit()
        item = self.get(mid)
        assert item is not None
        return item

    def get(self, memory_id: str) -> MemoryItem | None:
        with self._lock:
            r = self._conn.execute(
                f"SELECT {_COLS} FROM ai_memory_items WHERE id = ?", (memory_id,)
            ).fetchone()
        return self._item(r) if r else None

    def list(
        self, *, kind: str | None = None, limit: int = 100, offset: int = 0
    ) -> list[MemoryItem]:
        sql = f"SELECT {_COLS} FROM ai_memory_items"
        params: list[Any] = []
        if kind:
            sql += " WHERE kind = ?"
            params.append(kind)
        sql += " ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?"
        params += [max(1, min(limit, 500)), max(0, offset)]
        with self._lock:
            return [self._item(r) for r in self._conn.execute(sql, params).fetchall()]

    def update(
        self, memory_id: str, *, text: str | None = None, metadata: dict[str, Any] | None = None
    ) -> MemoryItem | None:
        cur = self.get(memory_id)
        if cur is None:
            return None
        _check_metadata(metadata)
        vec = None
        if text is not None:
            text = text.strip()
            if not text or len(text) > MAX_TEXT:
                raise ValueError(f"Memory text must be 1..{MAX_TEXT} characters.")
            vec = self._embed_one(text)
        with self._lock:
            row = self._conn.execute(
                "SELECT rowid FROM ai_memory_items WHERE id = ?", (memory_id,)
            ).fetchone()
            if row is None:
                return None
            if text is not None:
                self._conn.execute(
                    "UPDATE ai_memory_items SET text=?, embedding=?, embedding_model=?,"
                    " embedding_dim=?, updated_at=? WHERE id=?",
                    (
                        text,
                        pack_vector(vec) if vec else None,
                        self._model if vec else None,
                        len(vec) if vec else None,
                        _now(),
                        memory_id,
                    ),
                )
                self._conn.execute("DELETE FROM ai_memory_fts WHERE rowid = ?", (row["rowid"],))
                self._conn.execute(
                    "INSERT INTO ai_memory_fts (rowid, text) VALUES (?, ?)", (row["rowid"], text)
                )
            if metadata is not None:
                self._conn.execute(
                    "UPDATE ai_memory_items SET metadata=?, updated_at=? WHERE id=?",
                    (json.dumps(metadata), _now(), memory_id),
                )
            self._conn.commit()
        return self.get(memory_id)

    def delete(self, memory_id: str) -> bool:
        with self._lock:
            row = self._conn.execute(
                "SELECT rowid FROM ai_memory_items WHERE id = ?", (memory_id,)
            ).fetchone()
            if row is None:
                return False
            self._conn.execute("DELETE FROM ai_memory_fts WHERE rowid = ?", (row["rowid"],))
            self._conn.execute("DELETE FROM ai_memory_items WHERE id = ?", (memory_id,))
            self._conn.commit()
            self._checkpoint()
        return True

    def _checkpoint(self) -> None:
        """Fold the WAL into the database file and truncate it so deleted text does not linger
        in ``-wal`` (finding 6). Best effort: another reader may keep the checkpoint partial."""
        with contextlib.suppress(sqlite3.Error):
            self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchall()

    def delete_all(self, *, kind: str | None = None) -> int:
        with self._lock:
            where, params = ("WHERE kind = ?", (kind,)) if kind else ("", ())
            ids = [
                r["rowid"]
                for r in self._conn.execute(f"SELECT rowid FROM ai_memory_items {where}", params)
            ]
            for rid in ids:
                self._conn.execute("DELETE FROM ai_memory_fts WHERE rowid = ?", (rid,))
            self._conn.execute(f"DELETE FROM ai_memory_items {where}", params)
            self._conn.commit()
            self._checkpoint()
        return len(ids)

    def count(self, *, kind: str | None = None) -> int:
        sql, params = "SELECT COUNT(*) FROM ai_memory_items", ()
        if kind:
            sql, params = sql + " WHERE kind = ?", (kind,)
        with self._lock:
            return int(self._conn.execute(sql, params).fetchone()[0])

    def export(self, *, fmt: Literal["json", "markdown"] = "json") -> str:
        items: list[MemoryItem] = []
        while True:  # every row, page by page (a single page would silently drop the rest)
            page = self.list(limit=500, offset=len(items))
            items.extend(page)
            if len(page) < 500:
                break
        if fmt == "json":
            data = [i.model_dump(exclude={"has_embedding"}) for i in items]
            return json.dumps(data, ensure_ascii=False, indent=2)
        lines = ["# ASTA memories", ""]
        for i in items:
            lines.append(f"- **{i.kind}** ({i.origin}, {i.created_at}): {i.text}")
        return "\n".join(lines) + "\n"

    # -- retrieval ----------------------------------------------------------------------------
    def _keyword_ranked(self, query: str, kinds: list[str] | None, limit: int) -> list[str]:
        q = fts_query(query)
        if q is None:
            return []
        sql = (
            "SELECT i.id FROM ai_memory_fts f JOIN ai_memory_items i ON i.rowid = f.rowid"
            " WHERE ai_memory_fts MATCH ?"
        )
        params: list[Any] = [q]
        if kinds:
            sql += f" AND i.kind IN ({','.join('?' * len(kinds))})"
            params += kinds
        sql += " ORDER BY bm25(ai_memory_fts) LIMIT ?"
        params.append(limit)
        with self._lock:
            try:
                return [r["id"] for r in self._conn.execute(sql, params).fetchall()]
            except sqlite3.OperationalError:
                return []

    def _vector_ranked(self, qvec: list[float], kinds: list[str] | None, limit: int) -> list[str]:
        sql = "SELECT id, embedding FROM ai_memory_items WHERE embedding IS NOT NULL"
        params: list[Any] = []
        if kinds:
            sql += f" AND kind IN ({','.join('?' * len(kinds))})"
            params += kinds
        sql += " AND embedding_model = ? AND embedding_dim = ?"
        params += [self._model, len(qvec)]
        q = _normalize(qvec)
        scored: list[tuple[float, str]] = []
        with self._lock:
            for r in self._conn.execute(sql, params):
                s = _dot(q, unpack_vector(r["embedding"]))
                if s >= self._min_sim:
                    scored.append((s, r["id"]))
        scored.sort(reverse=True)
        return [i for _, i in scored[:limit]]

    def search(
        self, query: str, *, k: int = 5, token_budget: int = 600, kinds: list[str] | None = None
    ) -> list[MemoryItem]:
        pool = max(k * 4, 20)
        kw = self._keyword_ranked(query, kinds, pool)
        vec_ids: list[str] = []
        qvec = self._embed_one(query) if query.strip() else None
        if qvec:
            vec_ids = self._vector_ranked(qvec, kinds, pool)
        scores: dict[str, float] = {}
        for ranking in (kw, vec_ids):
            for rank, mid in enumerate(ranking):
                scores[mid] = scores.get(mid, 0.0) + 1.0 / (RRF_K + rank + 1)
        out: list[MemoryItem] = []
        used = 0
        for mid in sorted(scores, key=lambda m: scores[m], reverse=True):
            item = self.get(mid)
            if item is None:
                continue
            cost = estimate_tokens(item.text)
            if used + cost > token_budget:
                continue
            out.append(item)
            used += cost
            if len(out) >= k:
                break
        return out
