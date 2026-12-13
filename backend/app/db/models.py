"""SQLAlchemy 2 models. All timestamps are timezone-aware UTC (see ``UTCDateTime``)."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.db.types import UTCDateTime


class Base(DeclarativeBase):
    pass


def new_id() -> str:
    return str(uuid.uuid4())


class Stamped:
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class Scoped(Stamped):
    workspace_id: Mapped[str] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), index=True, nullable=False
    )


class Workspace(Stamped, Base):
    __tablename__ = "workspaces"
    name: Mapped[str] = mapped_column(String(200), nullable=False)


class UserProfile(Scoped, Base):
    __tablename__ = "user_profiles"
    __table_args__ = (UniqueConstraint("workspace_id", name="uq_profile_workspace"),)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False, default="")


class UserPreferences(Scoped, Base):
    __tablename__ = "user_preferences"
    __table_args__ = (UniqueConstraint("workspace_id", name="uq_prefs_workspace"),)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="UTC")
    locale: Mapped[str] = mapped_column(String(8), nullable=False, default="en")
    week_start: Mapped[str] = mapped_column(String(10), nullable=False, default="monday")
    default_slot_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    work_start: Mapped[str] = mapped_column(String(5), nullable=False, default="09:00")
    work_end: Mapped[str] = mapped_column(String(5), nullable=False, default="17:00")
    work_days: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)
    buffer_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    preferred_time_of_day: Mapped[str] = mapped_column(
        String(12), nullable=False, default="any", server_default="any"
    )
    # Defaults for a task linked to an event (each can still be changed on the task itself).
    link_deadline_before_event: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="1"
    )
    # A linked task is meant to be done during the event: due when it ends, unless the user
    # picks "before it starts" (prep work). Minutes count back from that end or start.
    link_deadline_anchor: Mapped[str] = mapped_column(
        String(8), nullable=False, default="end", server_default="end"
    )
    link_deadline_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    link_remind: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="1"
    )
    link_remind_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1440, server_default="1440"
    )
    link_take_category: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="1"
    )


class ImportJob(Scoped, Base):
    """One import run (a pasted text, an uploaded file or a calendar file) and its outcome."""

    __tablename__ = "import_jobs"
    adapter: Mapped[str] = mapped_column(String(50), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="processing")
    label: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    items_total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    items_created: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    items_duplicate: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    items_failed: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    warnings: Mapped[dict[str, int]] = mapped_column(JSON, nullable=False, default=dict)
    result: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)  # ids only
    error_code: Mapped[str | None] = mapped_column(String(40))
    started_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class SourceItem(Scoped, Base):
    """Provenance record of one imported item (never contains instructions to follow)."""

    __tablename__ = "source_items"
    __table_args__ = (
        UniqueConstraint("workspace_id", "adapter", "content_hash", name="uq_src_hash"),
        Index("uq_src_external", "workspace_id", "adapter", "external_id", unique=True),
    )
    source_id: Mapped[str | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL"), nullable=True
    )
    job_id: Mapped[str | None] = mapped_column(
        ForeignKey("import_jobs.id", ondelete="SET NULL"), index=True
    )
    adapter: Mapped[str] = mapped_column(String(50), nullable=False)
    kind: Mapped[str] = mapped_column(String(12), nullable=False, default="text")
    external_id: Mapped[str | None] = mapped_column(String(500))
    content_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    # Untrusted imported text for text-only items; documents keep theirs in Document.
    text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    meta: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    original_created_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    imported_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    processing_status: Mapped[str] = mapped_column(String(20), nullable=False, default="received")


class Source(Scoped, Base):
    __tablename__ = "sources"
    adapter: Mapped[str] = mapped_column(String(50), nullable=False)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="disconnected")
    # No secrets here: credentials live in the OS keychain (referenced by id only).


class Category(Scoped, Base):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("workspace_id", "name", name="uq_category_name"),)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    color_token: Mapped[str] = mapped_column(String(32), nullable=False, default="category-1")
    icon: Mapped[str | None] = mapped_column(String(32))
    # Order in pickers, filters and Settings (the user can reorder); ties fall back to the name.
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")


class Reminder(Scoped, Base):
    """A reminder on a task, work session, event or deadline: relative offset or absolute time."""

    __tablename__ = "reminders"
    __table_args__ = (
        Index("ix_reminders_target", "target_type", "target_id"),
        Index("ix_reminders_ws_status", "workspace_id", "status"),
    )
    target_type: Mapped[str] = mapped_column(String(16), nullable=False)
    target_id: Mapped[str] = mapped_column(String(36), nullable=False)
    offset_minutes: Mapped[int | None] = mapped_column(Integer)  # minutes before the anchor
    remind_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    channel: Mapped[str] = mapped_column(String(12), nullable=False, default="in_app")
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="active")
    snoozed_until: Mapped[datetime | None] = mapped_column(UTCDateTime)
    dismissed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class CheckInAnswer(Scoped, Base):
    """The user's answer about one past occurrence of an event ("did it happen?").

    One row per occurrence, so each week of a repeating event is answered on its own. Tasks need
    no row: answering a task changes its status."""

    __tablename__ = "checkin_answers"
    __table_args__ = (
        UniqueConstraint(
            "workspace_id", "event_id", "occurrence_start", name="uq_checkin_occurrence"
        ),
    )
    event_id: Mapped[str] = mapped_column(
        ForeignKey("calendar_events.id", ondelete="CASCADE"), index=True, nullable=False
    )
    occurrence_start: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    answer: Mapped[str] = mapped_column(String(12), nullable=False)  # "done" | "skipped"


class Task(Scoped, Base):
    __tablename__ = "tasks"
    __table_args__ = (
        Index("ix_tasks_ws_status", "workspace_id", "status"),
        Index("ix_tasks_deadline", "deadline_at"),
    )
    kind: Mapped[str] = mapped_column(String(12), nullable=False, default="task")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    priority: Mapped[str] = mapped_column(String(10), nullable=False, default="medium")
    category: Mapped[str | None] = mapped_column(String(64))
    category_id: Mapped[str | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="pending")
    deadline_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    estimated_minutes: Mapped[int | None] = mapped_column(Integer)
    recurrence_rule: Mapped[str | None] = mapped_column(String(500))
    recurrence_parent_id: Mapped[str | None] = mapped_column(
        ForeignKey("tasks.id", ondelete="SET NULL"), index=True
    )
    parent_task_id: Mapped[str | None] = mapped_column(
        ForeignKey("tasks.id", ondelete="SET NULL"), index=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    canceled_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    timezone: Mapped[str | None] = mapped_column(String(64))
    source_item_id: Mapped[str | None] = mapped_column(
        ForeignKey("source_items.id", ondelete="SET NULL")
    )
    # Optional link to the calendar event this task gets you ready for. For a repeating event
    # ``event_occurrence_start`` names the one occurrence; for a single event it is None.
    event_id: Mapped[str | None] = mapped_column(
        ForeignKey("calendar_events.id", ondelete="SET NULL"), index=True
    )
    event_occurrence_start: Mapped[datetime | None] = mapped_column(UTCDateTime)


class TaskHistory(Scoped, Base):
    __tablename__ = "task_history"
    task_id: Mapped[str] = mapped_column(
        ForeignKey("tasks.id", ondelete="CASCADE"), index=True, nullable=False
    )
    field: Mapped[str] = mapped_column(String(50), nullable=False)
    old_value: Mapped[str | None] = mapped_column(Text)
    new_value: Mapped[str | None] = mapped_column(Text)
    actor: Mapped[str] = mapped_column(String(10), nullable=False)
    at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class WorkSession(Scoped, Base):
    __tablename__ = "work_sessions"
    __table_args__ = (Index("ix_sessions_range", "workspace_id", "start_at", "end_at"),)
    task_id: Mapped[str] = mapped_column(
        ForeignKey("tasks.id", ondelete="CASCADE"), index=True, nullable=False
    )
    start_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    end_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="planned")


class CalendarEvent(Scoped, Base):
    __tablename__ = "calendar_events"
    __table_args__ = (Index("ix_events_range", "workspace_id", "start_at", "end_at"),)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    start_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    end_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    all_day: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    location: Mapped[str | None] = mapped_column(String(300))
    recurrence_rule: Mapped[str | None] = mapped_column(String(500))
    is_fixed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    status: Mapped[str] = mapped_column(
        String(12), nullable=False, default="scheduled", server_default="scheduled"
    )  # "scheduled" or "canceled" (kept, greyed out, no conflicts, no reminders)
    category: Mapped[str | None] = mapped_column(String(64))
    category_id: Mapped[str | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    timezone: Mapped[str | None] = mapped_column(String(64))
    source_item_id: Mapped[str | None] = mapped_column(
        ForeignKey("source_items.id", ondelete="SET NULL")
    )


class Note(Scoped, Base):
    __tablename__ = "notes"
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    folder: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Set when the note was created by approving an AI Inbox item (imported = untrusted text).
    source_item_id: Mapped[str | None] = mapped_column(
        ForeignKey("source_items.id", ondelete="SET NULL")
    )


class Document(Scoped, Base):
    """Metadata and extracted text of an imported file (the file itself is not kept)."""

    __tablename__ = "documents"
    filename: Mapped[str] = mapped_column(String(300), nullable=False)
    mime: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    storage_path: Mapped[str | None] = mapped_column(String(500))
    extracted_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    page_count: Mapped[int | None] = mapped_column(Integer)
    truncated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    source_item_id: Mapped[str | None] = mapped_column(
        ForeignKey("source_items.id", ondelete="SET NULL")
    )


class InboxItem(Scoped, Base):
    """AI Inbox entry: a proposal that only becomes a task/event/note after user approval."""

    __tablename__ = "inbox_items"
    __table_args__ = (Index("uq_inbox_dedupe", "workspace_id", "dedupe_key", unique=True),)
    source_item_id: Mapped[str | None] = mapped_column(
        ForeignKey("source_items.id", ondelete="SET NULL")
    )
    document_id: Mapped[str | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    classification: Mapped[str] = mapped_column(String(30), nullable=False)
    proposed_payload: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    evidence: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    confidence: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending_review")
    dedupe_key: Mapped[str | None] = mapped_column(String(64))
    resolved_entity: Mapped[str | None] = mapped_column(String(20))
    resolved_id: Mapped[str | None] = mapped_column(String(36))
    resolved_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Conversation(Scoped, Base):
    __tablename__ = "conversations"
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="")


class ConversationMessage(Scoped, Base):
    __tablename__ = "conversation_messages"
    conversation_id: Mapped[str] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(12), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)


class Memory(Scoped, Base):
    __tablename__ = "memories"
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    user_editable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class AuditLog(Scoped, Base):
    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_entity", "entity", "entity_id"),)
    actor: Mapped[str] = mapped_column(String(10), nullable=False)
    action: Mapped[str] = mapped_column(String(60), nullable=False)
    entity: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(36), nullable=False)
    before: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    after: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    tool_call_id: Mapped[str | None] = mapped_column(String(64))


class SyncRecord(Scoped, Base):
    __tablename__ = "sync_records"
    __table_args__ = (Index("ix_sync_entity", "entity", "entity_id"),)
    entity: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(36), nullable=False)
    op: Mapped[str] = mapped_column(String(10), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    device_id: Mapped[str] = mapped_column(String(64), nullable=False)
    at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


# ---- ASTA (production assistant) tables, migration 0005 --------------------------------------
class AiMemoryItem(Base):
    """Retrieval memory item (ADR-0010). Created and queried by ``app.ai.memory`` with raw SQL.

    Single-user, single-workspace database: no ``workspace_id`` (see ``GLOBAL_TABLES`` in the data
    service). Timestamps are ISO-8601 text written by the memory store. ``embedding`` is a derived
    float32 index and is excluded from exports.
    """

    __tablename__ = "ai_memory_items"
    __table_args__ = (Index("ix_ai_memory_kind", "kind"), {"sqlite_autoincrement": True})
    rowid: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    id: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str | None] = mapped_column(Text)
    origin: Mapped[str] = mapped_column(Text, nullable=False, default="user", server_default="user")
    meta: Mapped[str] = mapped_column(
        "metadata", Text, nullable=False, default="{}", server_default="{}"
    )
    created_at: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary)
    embedding_model: Mapped[str | None] = mapped_column(Text)
    embedding_dim: Mapped[int | None] = mapped_column(Integer)


class AiConversation(Scoped, Base):
    """Server-side ASTA conversation state: the sticky taint flag (the client cannot clear it)."""

    __tablename__ = "ai_conversations"
    tainted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class AiPendingAction(Scoped, Base):
    """A proposed ASTA action waiting for the user's confirmation (survives restarts)."""

    __tablename__ = "ai_pending_actions"
    __table_args__ = (Index("ix_ai_pending_conv", "conversation_id"),)
    tool: Mapped[str] = mapped_column(String(60), nullable=False)
    tier: Mapped[str] = mapped_column(String(12), nullable=False)
    arguments: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="")
    reasons: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    targets: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    conversation_id: Mapped[str | None] = mapped_column(String(36))
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class AiMetricRow(Scoped, Base):
    """One AI call (R-148). Never contains prompt or response text."""

    __tablename__ = "ai_metrics"
    provider: Mapped[str] = mapped_column(String(30), nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    operation: Mapped[str] = mapped_column(String(40), nullable=False)
    prompt_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    latency_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    ttft_ms: Mapped[float | None] = mapped_column(Float)
    error_kind: Mapped[str | None] = mapped_column(String(30))
    at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)


class CalendarFeed(Scoped, Base):
    """A subscribed iCalendar feed. The feed URL is a credential and lives in the OS keychain
    (name ``feed:<id>``); only the host name is kept here for display."""

    __tablename__ = "calendar_feeds"
    __table_args__ = (UniqueConstraint("workspace_id", "url_hash", name="uq_feed_url"),)
    label: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    host: Mapped[str] = mapped_column(String(255), nullable=False)
    url_hash: Mapped[str] = mapped_column(String(64), nullable=False)  # only prevents duplicates
    source_id: Mapped[str | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="active")
    interval_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=360)
    etag: Mapped[str | None] = mapped_column(String(300))
    last_modified: Mapped[str | None] = mapped_column(String(100))
    body_hash: Mapped[str | None] = mapped_column(String(64))
    last_fetched_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    last_success_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    next_fetch_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    consecutive_failures: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_code: Mapped[str | None] = mapped_column(String(40))
    items_imported: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
