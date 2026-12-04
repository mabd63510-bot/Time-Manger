"""Pydantic v2 schemas: the source of the OpenAPI contract. Strict, aware datetimes only."""

from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.domain.enums import Locale, Priority, SessionStatus, TaskKind, TaskStatus, WeekStart
from app.domain.errors import DomainError
from app.domain.recurrence import get_zone, validate_rrule

MIN_DT = datetime(1970, 1, 1, tzinfo=UTC)
MAX_DT = datetime(2200, 1, 1, tzinfo=UTC)


def _utc(v: datetime) -> datetime:
    try:
        v = v.astimezone(UTC)
    except (OverflowError, ValueError) as exc:
        raise ValueError("datetime out of range") from exc
    if not MIN_DT <= v <= MAX_DT:
        raise ValueError("datetime must be between 1970-01-01 and 2200-01-01")
    return v


UtcDt = Annotated[AwareDatetime, AfterValidator(_utc)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
Slot = Literal[15, 30, 60]
HHMM = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


def _rule(v: str | None, allow_count: bool = True) -> str | None:
    # Syntax only here; the services re-validate in the item's zone with its start date.
    if v is None:
        return None
    try:
        return validate_rrule(v, allow_count=allow_count, check_occurrence=False)
    except DomainError as exc:
        raise ValueError(exc.message) from exc


def _task_rule(v: str | None) -> str | None:
    return _rule(v, allow_count=False)


def _event_rule(v: str | None) -> str | None:
    return _rule(v)


def _zone(v: str | None) -> str | None:
    if v is None:
        return None
    try:
        get_zone(v)
    except DomainError as exc:
        raise ValueError(exc.message) from exc
    return v


class In(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ErrorBody(BaseModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(BaseModel):
    error: ErrorBody


# ---- tasks ------------------------------------------------------------------------------
class TaskCreate(In):
    kind: TaskKind = TaskKind.TASK
    title: Title
    description: str = Field(default="", max_length=10_000)
    priority: Priority = Priority.MEDIUM
    category: Short | None = None
    deadline_at: UtcDt | None = None
    estimated_minutes: int | None = Field(default=None, ge=1, le=60 * 24 * 30)
    recurrence_rule: str | None = Field(default=None, max_length=500)
    parent_task_id: str | None = Field(default=None, max_length=36)
    timezone: str | None = None

    _chk_rule = field_validator("recurrence_rule")(_task_rule)
    _chk_tz = field_validator("timezone")(_zone)


class TaskUpdate(In):
    kind: TaskKind | None = None
    title: Title | None = None
    description: str | None = Field(default=None, max_length=10_000)
    priority: Priority | None = None
    category: Short | None = None
    deadline_at: UtcDt | None = None
    estimated_minutes: int | None = Field(default=None, ge=1, le=60 * 24 * 30)
    recurrence_rule: str | None = Field(default=None, max_length=500)
    parent_task_id: str | None = Field(default=None, max_length=36)
    timezone: str | None = None

    _chk_rule = field_validator("recurrence_rule")(_task_rule)
    _chk_tz = field_validator("timezone")(_zone)

    @model_validator(mode="after")
    def _no_null_required(self) -> "TaskUpdate":
        for name in ("kind", "title", "description", "priority"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class TaskOut(Out):
    id: str
    kind: TaskKind
    title: str
    description: str
    priority: Priority
    category: str | None
    status: TaskStatus
    deadline_at: UtcDt | None
    estimated_minutes: int | None
    recurrence_rule: str | None
    recurrence_parent_id: str | None
    parent_task_id: str | None
    completed_at: UtcDt | None
    canceled_at: UtcDt | None
    timezone: str | None
    created_at: UtcDt
    updated_at: UtcDt


class TaskList(BaseModel):
    items: list[TaskOut]
    total: int


class TransitionIn(In):
    to: TaskStatus


class TransitionOut(BaseModel):
    task: TaskOut
    next_task: TaskOut | None = None


class TaskHistoryOut(Out):
    id: str
    task_id: str
    field: str
    old_value: str | None
    new_value: str | None
    actor: str
    at: UtcDt


# ---- work sessions ----------------------------------------------------------------------
class SessionCreate(In):
    task_id: str = Field(max_length=36)
    start_at: UtcDt
    end_at: UtcDt
    allow_conflict: bool = False

    @model_validator(mode="after")
    def _range(self) -> "SessionCreate":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        if self.end_at - self.start_at > timedelta(hours=24):
            raise ValueError("a work session cannot exceed 24 hours")
        return self


class SessionUpdate(In):
    start_at: UtcDt | None = None
    end_at: UtcDt | None = None
    allow_conflict: bool = False


class SessionTransitionIn(In):
    to: SessionStatus
    allow_conflict: bool = False


class SessionOut(Out):
    id: str
    task_id: str
    start_at: UtcDt
    end_at: UtcDt
    status: SessionStatus
    created_at: UtcDt
    updated_at: UtcDt


# ---- events -----------------------------------------------------------------------------
class EventBase(In):
    title: Title
    description: str = Field(default="", max_length=10_000)
    start_at: UtcDt
    end_at: UtcDt
    all_day: bool = False
    location: str | None = Field(default=None, max_length=300)
    recurrence_rule: str | None = Field(default=None, max_length=500)
    is_fixed: bool = True
    category: Short | None = None
    timezone: str | None = None
    allow_conflict: bool = False

    _chk_rule = field_validator("recurrence_rule")(_event_rule)
    _chk_tz = field_validator("timezone")(_zone)

    @model_validator(mode="after")
    def _range(self) -> "EventBase":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        if self.end_at - self.start_at > timedelta(days=366):
            raise ValueError("an event cannot exceed 366 days")
        return self


class EventCreate(EventBase):
    pass


class EventUpdate(In):
    title: Title | None = None
    description: str | None = Field(default=None, max_length=10_000)
    start_at: UtcDt | None = None
    end_at: UtcDt | None = None
    all_day: bool | None = None
    location: str | None = Field(default=None, max_length=300)
    recurrence_rule: str | None = Field(default=None, max_length=500)
    is_fixed: bool | None = None
    category: Short | None = None
    timezone: str | None = None
    allow_conflict: bool = False

    _chk_rule = field_validator("recurrence_rule")(_event_rule)
    _chk_tz = field_validator("timezone")(_zone)


class EventOut(Out):
    id: str
    title: str
    description: str
    start_at: UtcDt
    end_at: UtcDt
    all_day: bool
    location: str | None
    recurrence_rule: str | None
    is_fixed: bool
    category: str | None
    timezone: str | None
    created_at: UtcDt
    updated_at: UtcDt


class EventList(BaseModel):
    items: list[EventOut]
    total: int


class EventOccurrence(BaseModel):
    event_id: str
    title: str
    start_at: UtcDt
    end_at: UtcDt
    all_day: bool
    is_fixed: bool
    is_recurring: bool
    location: str | None
    category: str | None


# ---- notes ------------------------------------------------------------------------------
class NoteCreate(In):
    title: Title
    body: str = Field(default="", max_length=200_000)
    folder: str = Field(default="", max_length=200)
    tags: list[Tag] = Field(default_factory=list, max_length=20)
    pinned: bool = False


class NoteUpdate(In):
    title: Title | None = None
    body: str | None = Field(default=None, max_length=200_000)
    folder: str | None = Field(default=None, max_length=200)
    tags: list[Tag] | None = Field(default=None, max_length=20)
    pinned: bool | None = None


class NoteOut(Out):
    id: str
    title: str
    body: str
    folder: str
    tags: list[str]
    pinned: bool
    created_at: UtcDt
    updated_at: UtcDt


class NoteListItem(BaseModel):
    id: str
    title: str
    folder: str
    tags: list[str]
    pinned: bool
    excerpt: str
    updated_at: UtcDt


class NoteList(BaseModel):
    items: list[NoteListItem]


class CountItem(BaseModel):
    name: str
    count: int


# ---- preferences / profile --------------------------------------------------------------
class PreferencesUpdate(In):
    timezone: str | None = None
    locale: Locale | None = None
    week_start: WeekStart | None = None
    default_slot_minutes: Slot | None = None
    work_start: HHMM | None = None
    work_end: HHMM | None = None
    work_days: list[Annotated[int, Field(ge=1, le=7)]] | None = Field(default=None, max_length=7)
    buffer_minutes: int | None = Field(default=None, ge=0, le=240)

    _chk_tz = field_validator("timezone")(_zone)

    @model_validator(mode="after")
    def _no_nulls(self) -> "PreferencesUpdate":
        for name in self.model_fields_set:
            if getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class PreferencesOut(Out):
    timezone: str
    locale: Locale
    week_start: WeekStart
    default_slot_minutes: Slot
    work_start: str
    work_end: str
    work_days: list[int]
    buffer_minutes: int
    updated_at: UtcDt


class ProfileUpdate(In):
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]


class ProfileOut(Out):
    id: str
    display_name: str
    updated_at: UtcDt


# ---- calendar / availability ------------------------------------------------------------
class CalendarItem(BaseModel):
    kind: Literal["event", "work_session", "deadline"]
    id: str
    title: str
    start_at: UtcDt
    end_at: UtcDt
    all_day: bool
    status: str  # task/session status, or "scheduled" for events; the UI maps it to colors
    is_fixed: bool
    task_id: str | None
    priority: str | None
    category: str | None


class ConflictItem(BaseModel):
    kind: str
    id: str
    title: str
    start_at: UtcDt
    end_at: UtcDt
    is_fixed: bool


class ConflictPair(BaseModel):
    a: ConflictItem
    b: ConflictItem


class CalendarOut(BaseModel):
    start: UtcDt
    end: UtcDt
    items: list[CalendarItem]
    conflicts: list[ConflictPair]


class SlotOut(BaseModel):
    start_at: UtcDt
    end_at: UtcDt


class AvailabilityOut(BaseModel):
    slot_minutes: int
    slots: list[SlotOut]


class FindIn(In):
    duration_minutes: int = Field(ge=5, le=60 * 24)
    start: UtcDt
    end: UtcDt
    slot_minutes: Slot | None = None
    limit: int = Field(default=20, ge=1, le=200)

    @model_validator(mode="after")
    def _range(self) -> "FindIn":
        if self.end <= self.start:
            raise ValueError("end must be after start")
        if self.end - self.start > timedelta(days=366):
            raise ValueError("range cannot exceed 366 days")
        return self


class ImpossibleOut(BaseModel):
    requested_minutes: int
    available_minutes: int
    longest_block_minutes: int
    shortfall_minutes: int
    reasons: list[str]


class FindOut(BaseModel):
    status: Literal["ok", "impossible"]
    slot_minutes: int
    candidates: list[SlotOut] = Field(default_factory=list)
    impossible: ImpossibleOut | None = None


# ---- misc -------------------------------------------------------------------------------
class AuditOut(Out):
    id: str
    at: UtcDt
    actor: str
    action: str
    entity: str
    entity_id: str
    before: dict[str, Any] | None
    after: dict[str, Any] | None


class AuditList(BaseModel):
    items: list[AuditOut]
    total: int


class GenericRow(Out):
    id: str
    created_at: UtcDt
    updated_at: UtcDt


class SourceOut(GenericRow):
    adapter: str
    display_name: str
    status: str


class DocumentOut(GenericRow):
    filename: str
    mime: str
    size_bytes: int


class InboxOut(GenericRow):
    classification: str
    status: str
    proposed_payload: dict[str, Any]


class MemoryOut(GenericRow):
    kind: str
    content: str
    source: str
    user_editable: bool


class ConversationOut(GenericRow):
    title: str


class HealthOut(BaseModel):
    status: Literal["ok"]
    version: str
    ai: Literal["not_connected"]
    database: Literal["ok"]
