"""Notes with FTS5 search (index maintained by database triggers)."""

import re
from collections import Counter
from typing import Any

from sqlalchemy import func, select, text

from app.db.models import Note
from app.errors import NotFound
from app.services.base import BaseService, snapshot

EXCERPT = 160


def fts_query(q: str) -> str | None:
    """Turn free text into a safe FTS5 query: quoted prefix tokens, ANDed."""
    tokens = re.findall(r"\w+", q, flags=re.UNICODE)[:10]
    if not tokens:
        return None
    return " ".join(f'"{t}"*' for t in tokens)


class NoteService(BaseService):
    def get(self, note_id: str) -> Note:
        note = self.get_scoped(Note, note_id)
        if note is None:
            raise NotFound("Note not found")
        return note

    def create(self, data: dict[str, Any]) -> Note:
        note = self.add(
            Note,
            title=data["title"],
            body=data.get("body", ""),
            folder=data.get("folder", ""),
            tags=sorted(set(data.get("tags", []))),
            pinned=data.get("pinned", False),
            source_item_id=data.get("source_item_id"),
        )
        self.s.flush()
        self.record("create", "note", note.id, None, snapshot(note))
        self.s.commit()
        return note

    def update(self, note_id: str, changes: dict[str, Any]) -> Note:
        note = self.get(note_id)
        before = snapshot(note)
        for k in ("title", "body", "folder", "pinned"):
            if k in changes:
                setattr(note, k, changes[k])
        if "tags" in changes:
            note.tags = sorted(set(changes["tags"]))
        note.updated_at = self.ctx.now
        self.s.flush()
        self.record("update", "note", note.id, before, snapshot(note))
        self.s.commit()
        return note

    def delete(self, note_id: str) -> None:
        note = self.get(note_id)
        self.record("delete", "note", note.id, snapshot(note), None)
        self.s.delete(note)
        self.s.commit()
        self.checkpoint()

    def search(
        self,
        *,
        q: str | None = None,
        folder: str | None = None,
        tag: str | None = None,
        pinned: bool | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[tuple[Note, str]]:
        params: dict[str, Any] = {"w": self.ctx.workspace_id, "limit": limit, "offset": offset}
        where = ["n.workspace_id = :w"]
        select_snip = "''"
        join = ""
        order = "n.pinned DESC, n.updated_at DESC, n.id"
        if q:
            match = fts_query(q)
            if match is None:
                return []
            join = "JOIN notes_fts ON notes_fts.note_id = n.id"
            where.append("notes_fts MATCH :match")
            params["match"] = match
            select_snip = "snippet(notes_fts, 2, '', '', '...', 16)"
            order = "bm25(notes_fts), n.id"
        if folder is not None:
            where.append("n.folder = :folder")
            params["folder"] = folder
        if tag:
            where.append("EXISTS (SELECT 1 FROM json_each(n.tags) WHERE value = :tag)")
            params["tag"] = tag
        if pinned is not None:
            where.append("n.pinned = :pinned")
            params["pinned"] = int(pinned)
        # Only fixed SQL fragments are interpolated; values are bound parameters.
        sql = text(
            f"SELECT n.id, {select_snip} FROM notes n {join} "  # noqa: S608
            f"WHERE {' AND '.join(where)} ORDER BY {order} LIMIT :limit OFFSET :offset"
        )
        rows = self.s.execute(sql, params).all()
        if not rows:
            return []
        ids = [r[0] for r in rows]
        notes = {n.id: n for n in self.s.scalars(select(Note).where(Note.id.in_(ids)))}
        return [(notes[nid], snip or notes[nid].body[:EXCERPT]) for nid, snip in rows]

    def folders(self) -> list[tuple[str, int]]:
        rows = self.s.execute(
            select(Note.folder, func.count())
            .where(Note.workspace_id == self.ctx.workspace_id)
            .group_by(Note.folder)
            .order_by(Note.folder)
        ).all()
        return [(f, c) for f, c in rows]

    def tags(self) -> list[tuple[str, int]]:
        counter: Counter[str] = Counter()
        for (tags,) in self.s.execute(
            select(Note.tags).where(Note.workspace_id == self.ctx.workspace_id)
        ):
            counter.update(tags or [])
        return sorted(counter.items())
