"""Documents: metadata plus extracted text, searchable with FTS5 (prefix, Hebrew/Arabic)."""

import re
from typing import Any

from sqlalchemy import func, select, text

from app.db.models import Document, InboxItem, SourceItem
from app.errors import NotFound
from app.services.base import BaseService, snapshot
from app.services.notes import fts_query

SNIPPET_TOKENS = 16


class DocumentService(BaseService):
    def get(self, doc_id: str) -> Document:
        doc = self.get_scoped(Document, doc_id)
        if doc is None:
            raise NotFound("Document not found")
        return doc

    def list_docs(
        self, q: str | None, limit: int, offset: int
    ) -> tuple[list[tuple[Document, str | None]], int]:
        ws = self.ctx.workspace_id
        match = fts_query(q) if q else None
        if q and match is None:
            return [], 0
        if match is None:
            cond = Document.workspace_id == ws
            total = self.s.scalar(select(func.count()).select_from(Document).where(cond)) or 0
            rows = self.s.scalars(
                select(Document)
                .where(cond)
                .order_by(Document.created_at.desc(), Document.id)
                .limit(limit)
                .offset(offset)
            )
            return [(d, None) for d in rows], total
        base = (
            "FROM documents_fts JOIN documents d ON d.id = documents_fts.doc_id "
            "WHERE documents_fts MATCH :q AND d.workspace_id = :ws"
        )
        total = self.s.execute(text(f"SELECT count(*) {base}"), {"q": match, "ws": ws}).scalar()
        hits = self.s.execute(
            text(
                f"SELECT d.id, snippet(documents_fts, 2, '', '', ' … ', {SNIPPET_TOKENS}) {base} "
                "ORDER BY bm25(documents_fts), d.id LIMIT :l OFFSET :o"
            ),
            {"q": match, "ws": ws, "l": limit, "o": offset},
        ).all()
        docs = {
            d.id: d
            for d in self.s.scalars(select(Document).where(Document.id.in_([h[0] for h in hits])))
        }
        return [(docs[h[0]], re.sub(r"\s+", " ", h[1] or "").strip()) for h in hits], int(
            total or 0
        )

    def delete(self, doc_id: str) -> dict[str, Any]:
        """Delete a document with its provenance record and inbox proposals (tasks, events and
        notes already created from it are kept)."""
        doc = self.get(doc_id)
        removed = {"inbox_items": 0}
        si = self.s.get(SourceItem, doc.source_item_id) if doc.source_item_id else None
        if si is not None:
            for row in self.s.scalars(select(InboxItem).where(InboxItem.source_item_id == si.id)):
                self.record("delete", "inbox_item", row.id, snapshot(row), None)
                self.s.delete(row)
                removed["inbox_items"] += 1
        self.record("delete", "document", doc.id, snapshot(doc), {"deleted": removed})
        self.s.delete(doc)
        self.s.flush()
        if si is not None:
            self.record("delete", "source_item", si.id, snapshot(si), None)
            self.s.delete(si)
        self.s.commit()
        self.checkpoint()
        return removed
