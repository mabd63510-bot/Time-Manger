"""AI Inbox: review, edit, approve or reject proposals. Approval is the only way imported
content becomes a task, event or note, and it always goes through the normal services."""

from datetime import UTC, datetime, time
from typing import Any

from pydantic import ValidationError
from sqlalchemy import func, select

from app.db.models import Document, InboxItem, SourceItem
from app.errors import Conflict, NotFound, ValidationFailed
from app.ingestion.payloads import (
    KINDS,
    EventPayload,
    NotePayload,
    TaskPayload,
    error_details,
    validate_payload,
)
from app.services.base import BaseService, snapshot
from app.services.categories import CategoryService
from app.services.events import EventService
from app.services.links import LinkService
from app.services.notes import NoteService
from app.services.tasks import TaskService

PENDING = "pending_review"


class InboxService(BaseService):
    def get(self, item_id: str) -> InboxItem:
        row = self.get_scoped(InboxItem, item_id)
        if row is None:
            raise NotFound("Inbox item not found")
        return row

    def list_items(
        self, *, status: str | None, classification: str | None, limit: int, offset: int
    ) -> tuple[list[InboxItem], int]:
        conds = [InboxItem.workspace_id == self.ctx.workspace_id]
        if status:
            conds.append(InboxItem.status == status)
        if classification:
            conds.append(InboxItem.classification == classification)
        total = self.s.scalar(select(func.count()).select_from(InboxItem).where(*conds)) or 0
        rows = self.s.scalars(
            select(InboxItem)
            .where(*conds)
            .order_by(InboxItem.created_at.desc(), InboxItem.id)
            .limit(limit)
            .offset(offset)
        )
        return list(rows), total

    def view(self, row: InboxItem) -> dict[str, Any]:
        out = {c.key: getattr(row, c.key) for c in InboxItem.__table__.columns}
        out["title"] = (row.proposed_payload or {}).get("title") or ""
        si = self.s.get(SourceItem, row.source_item_id) if row.source_item_id else None
        out["provenance"] = (
            None
            if si is None
            else {
                "source": si.adapter,
                "external_id": si.external_id,
                "content_hash": si.content_hash,
                "imported_at": si.imported_at,
                "processing_status": si.processing_status,
                "job_id": si.job_id,
            }
        )
        return out

    # ---- commands ------------------------------------------------------------------------
    def _pending(self, item_id: str) -> InboxItem:
        row = self.get(item_id)
        if row.status != PENDING:
            raise Conflict("This inbox item was already resolved.", code="inbox_already_resolved")
        return row

    def _validated(self, kind: str, payload: dict[str, Any]) -> Any:
        try:
            return validate_payload(kind, payload)
        except ValidationError as exc:
            raise ValidationFailed("Invalid inbox payload.", details=error_details(exc)) from exc

    def edit(
        self, item_id: str, classification: str | None, payload: dict[str, Any] | None
    ) -> InboxItem:
        row = self._pending(item_id)
        before = snapshot(row)
        kind = classification or row.classification
        if kind not in KINDS:
            raise ValidationFailed("Unknown classification.")
        merged: dict[str, Any] = dict(row.proposed_payload or {})
        if kind != row.classification:  # a new kind starts from its own fields (title is kept)
            merged = {"title": merged["title"]} if merged.get("title") else {}
        for key, value in (payload or {}).items():
            if value is None:
                merged.pop(key, None)
            else:
                merged[key] = value
        model = self._validated(kind, merged)
        row.classification = kind
        row.proposed_payload = model.model_dump(mode="json", exclude_none=True)
        row.updated_at = self.ctx.now
        self.s.flush()
        self.record("edit", "inbox_item", row.id, before, snapshot(row))
        self.s.commit()
        return row

    def reject(self, item_id: str) -> InboxItem:
        row = self._pending(item_id)
        before = snapshot(row)
        row.status = "rejected"
        row.resolved_at = row.updated_at = self.ctx.now
        self.record("reject", "inbox_item", row.id, before, snapshot(row))
        self.s.commit()
        return row

    def _source_text(self, row: InboxItem) -> str:
        if row.document_id:
            doc = self.s.get(Document, row.document_id)
            if doc is not None:
                return doc.extracted_text
        si = self.s.get(SourceItem, row.source_item_id) if row.source_item_id else None
        return si.text if si is not None else ""

    def approve(self, item_id: str, allow_conflict: bool = False) -> tuple[InboxItem, str, str]:
        row = self._pending(item_id)
        kind = row.classification
        if kind == "unclassified":
            raise Conflict(
                "Choose what this item is (task, event or note) before approving it.",
                code="inbox_needs_classification",
            )
        model = self._validated(kind, row.proposed_payload or {})
        source_item_id = row.source_item_id
        if kind == "task":
            assert isinstance(model, TaskPayload)
            data: dict[str, Any] = {
                "title": model.title, "description": model.description,
                "priority": model.priority, "category": self._category(model.category),
                "deadline_at": self._deadline(model),
                "estimated_minutes": model.estimated_minutes,
                "source_item_id": source_item_id,
            }  # fmt: skip
            if model.event_id:
                link = {**data, "event_id": model.event_id,
                        "event_occurrence_start": model.event_occurrence_start}  # fmt: skip
                try:  # the link's defaults: deadline before the event, its category, a reminder
                    link["event_reminder_minutes"] = LinkService(self.ctx).defaults(link)
                    data = link
                except (NotFound, ValidationFailed):  # the event is gone: approve without it
                    pass
            created = TaskService(self.ctx).create(data)
        elif kind == "event":
            assert isinstance(model, EventPayload)
            created = EventService(self.ctx).create(
                {**model.model_dump(), "category": self._category(model.category),
                 "allow_conflict": allow_conflict, "source_item_id": source_item_id}
            )  # fmt: skip
        else:
            assert isinstance(model, NotePayload)
            body = model.body or self._source_text(row)[:200_000]
            created = NoteService(self.ctx).create(
                {
                    "title": model.title,
                    "body": body,
                    "folder": model.folder,
                    "tags": model.tags,
                    "source_item_id": source_item_id,
                }
            )
        before = snapshot(row)
        row.status = "approved"
        row.resolved_entity, row.resolved_id = kind, created.id
        row.resolved_at = row.updated_at = self.ctx.now
        self.record("approve", "inbox_item", row.id, before, snapshot(row))
        self.s.commit()
        return row, kind, created.id

    def _category(self, name: str | None) -> str | None:
        """ASTA's category guess counts only if that category exists (it may have been deleted):
        otherwise the item stays uncategorized instead of getting a stray plain label."""
        if not name:
            return None
        cat = CategoryService(self.ctx).by_name(name)
        return cat.name if cat else None

    def _deadline(self, model: TaskPayload) -> datetime | None:
        if model.deadline_at is not None:
            return model.deadline_at
        if model.deadline_date is None:
            return None
        # A bare date means "by the end of that day" in the user's time zone (convention).
        end_of_day = datetime.combine(model.deadline_date, time(23, 59), tzinfo=self.user_zone())
        return end_of_day.astimezone(UTC)
