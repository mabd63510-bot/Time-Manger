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


class SourceItem(Scoped, Base):
    __tablename__ = "source_items"
    __table_args__ = (
        UniqueConstraint("workspace_id", "adapter", "content_hash", name="uq_src_hash"),
    )
    source_id: Mapped[str | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL"), nullable=True
    )
    adapter: Mapped[str] = mapped_column(String(50), nullable=False)
    external_id: Mapped[str | None] = mapped_column(String(500))
    content_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    original_created_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    imported_at: Mapped[datetime] = mapped_column(UTCDateTime, nullable=False)
    processing_status: Mapped[str] = mapped_column(String(20), nullable=False, default="received")


class Source(Scoped, Base):
    __tablename__ = "sources"
    adapter: Mapped[str] = mapped_column(String(50), nullable=False)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="disconnected")
    # No secrets here: credentials live in the OS keychain (referenced by id only).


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
    category: Mapped[str | None] = mapped_column(String(64))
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


class Document(Scoped, Base):
    """Metadata only; file contents are stored by a later phase."""

    __tablename__ = "documents"
    filename: Mapped[str] = mapped_column(String(300), nullable=False)
    mime: Mapped[str] = mapped_column(String(100), nullable=False, default="")
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    storage_path: Mapped[str | None] = mapped_column(String(500))
    source_item_id: Mapped[str | None] = mapped_column(
        ForeignKey("source_items.id", ondelete="SET NULL")
    )


class InboxItem(Scoped, Base):
    __tablename__ = "inbox_items"
    source_item_id: Mapped[str | None] = mapped_column(
        ForeignKey("source_items.id", ondelete="SET NULL")
    )
    classification: Mapped[str] = mapped_column(String(30), nullable=False)
    proposed_payload: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    confidence: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="proposed")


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
