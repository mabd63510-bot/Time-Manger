"""Documents: metadata plus extracted text, searchable with FTS5 (prefix, Hebrew/Arabic)."""

import re
from typing import Any

from sqlalchemy import func, select, text

from app.db.models import (
    CalendarEvent,
    Document,
    ImportJob,
    InboxItem,
    Note,
    SourceItem,
    Task,
)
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

    def _still_referenced(self, source_item_id: str) -> bool:
        for model in (Note, Task, CalendarEvent):
            if self.s.scalar(
                select(model.id).where(model.source_item_id == source_item_id).limit(1)
            ):
                return True
        return False

    def _scrub_job(self, job_id: str | None) -> None:
        """After the last document of an import job is gone, drop the file name and the file hash
        the job still carries (the job row itself stays as a history entry)."""
        job = self.s.get(ImportJob, job_id) if job_id else None
        if job is None or (not job.label and not job.content_hash):
            return
        remaining = self.s.scalar(
            select(func.count())
            .select_from(Document)
            .join(SourceItem, SourceItem.id == Document.source_item_id)
            .where(SourceItem.job_id == job.id)
        )
        if remaining:
            return
        before = snapshot(job)
        job.label, job.content_hash = "", ""
        job.updated_at = self.ctx.now
        self.record("update", "import_job", job.id, before, snapshot(job))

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
            if self._still_referenced(si.id):
                # A note/task/event created from this import keeps pointing at its provenance, so
                # ASTA keeps treating it as untrusted. Only the identifying data is dropped (the
                # tombstone hash also lets the file be imported again).
                before = snapshot(si)
                si.title, si.external_id, si.meta, si.text = "", None, {}, ""
                si.content_hash = f"deleted:{si.id}"
                si.processing_status = "document_deleted"
                self.record("update", "source_item", si.id, before, snapshot(si))
            else:
                self.record("delete", "source_item", si.id, snapshot(si), None)
                self.s.delete(si)
            self.s.flush()
            self._scrub_job(si.job_id)
        self.s.commit()
        self.checkpoint()
        return removed
