"""Pydantic v2 schemas: the source of the OpenAPI contract. Strict, aware datetimes only."""

from datetime import UTC, datetime, timedelta
from datetime import date as date_type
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

from app.domain.enums import (
    Locale,
    Priority,
    ReminderStatus,
    ReminderTarget,
    SessionStatus,
    TaskKind,
    TaskStatus,
    TimeOfDay,
    WeekStart,
)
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
    category_id: str | None = Field(default=None, max_length=36)
    deadline_at: UtcDt | None = None
    estimated_minutes: int | None = Field(default=None, ge=1, le=60 * 24 * 30)
    recurrence_rule: str | None = Field(default=None, max_length=500)
    parent_task_id: str | None = Field(default=None, max_length=36)
    timezone: str | None = None
    # Link to the event this task gets you ready for (for a repeating event: which occurrence).
    event_id: str | None = Field(default=None, max_length=36)
    event_occurrence_start: UtcDt | None = None
    # Remind this many minutes before the linked event if the task is not done yet.
    event_reminder_minutes: int | None = Field(default=None, ge=0, le=60 * 24 * 365)

    _chk_rule = field_validator("recurrence_rule")(_task_rule)
    _chk_tz = field_validator("timezone")(_zone)


class TaskUpdate(In):
    kind: TaskKind | None = None
    title: Title | None = None
    description: str | None = Field(default=None, max_length=10_000)
    priority: Priority | None = None
    category: Short | None = None
    category_id: str | None = Field(default=None, max_length=36)
    deadline_at: UtcDt | None = None
    estimated_minutes: int | None = Field(default=None, ge=1, le=60 * 24 * 30)
    recurrence_rule: str | None = Field(default=None, max_length=500)
    parent_task_id: str | None = Field(default=None, max_length=36)
    timezone: str | None = None
    event_id: str | None = Field(default=None, max_length=36)  # null unlinks
    event_occurrence_start: UtcDt | None = None
    event_reminder_minutes: int | None = Field(default=None, ge=0, le=60 * 24 * 365)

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
    category_id: str | None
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
    event_id: str | None = None
    event_occurrence_start: UtcDt | None = None
    event: "LinkedEventOut | None" = None
    event_reminder_minutes: int | None = None


class LinkedEventOut(BaseModel):
    """The event occurrence a task is linked to (for the chip on the task card)."""

    id: str
    title: str
    start_at: UtcDt
    end_at: UtcDt
    all_day: bool
    status: str
    category: str | None
    category_id: str | None
    is_recurring: bool


TaskOut.model_rebuild()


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
    category_id: str | None = Field(default=None, max_length=36)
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
    category_id: str | None = Field(default=None, max_length=36)
    timezone: str | None = None
    status: Literal["scheduled", "canceled"] | None = None
    allow_conflict: bool = False
    # What happens to linked tasks: move their deadlines along with the event, keep them,
    # unlink them, or (when canceling the event) cancel them too.
    linked_tasks: Literal["move", "keep", "unlink", "cancel"] | None = None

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
    status: Literal["scheduled", "canceled"]
    category: str | None
    category_id: str | None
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
    category_id: str | None = None
    linked_total: int = 0  # linked tasks (not canceled) for this occurrence
    linked_done: int = 0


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
    source_item_id: str | None = None  # set for notes approved from the AI Inbox (imported text)
    created_at: UtcDt
    updated_at: UtcDt


class NoteListItem(BaseModel):
    id: str
    title: str
    folder: str
    tags: list[str]
    pinned: bool
    source_item_id: str | None = None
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
    preferred_time_of_day: TimeOfDay | None = None
    link_deadline_before_event: bool | None = None
    link_deadline_anchor: Literal["start", "end"] | None = None
    link_deadline_minutes: int | None = Field(default=None, ge=0, le=60 * 24 * 30)
    link_remind: bool | None = None
    link_remind_minutes: int | None = Field(default=None, ge=0, le=60 * 24 * 30)
    link_take_category: bool | None = None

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
    preferred_time_of_day: TimeOfDay
    link_deadline_before_event: bool = True
    link_deadline_anchor: Literal["start", "end"] = "end"
    link_deadline_minutes: int = 0
    link_remind: bool = True
    link_remind_minutes: int = 1440
    link_take_category: bool = True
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
    category_id: str | None = None
    # The category color token (category-1..8) and icon so blocks can be tinted; None: none.
    category_color: str | None = None
    category_icon: str | None = None
    # Events: the occurrence's linked tasks (not canceled) and how many are done.
    linked_total: int = 0
    linked_done: int = 0
    # Deadlines and work sessions: the event the task is linked to.
    event_id: str | None = None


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
    tool_call_id: str | None = None  # set when ASTA made the change (its pending action id)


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
    # not_connected = AI off; connected; unreachable = provider on but Ollama is down;
    # model_missing = Ollama is up but the chat model is not installed.
    ai: Literal["not_connected", "connected", "unreachable", "model_missing"]
    database: Literal["ok"]


# ---- categories -------------------------------------------------------------------------
ColorToken = Literal[
    "category-1", "category-2", "category-3", "category-4",
    "category-5", "category-6", "category-7", "category-8",
]  # fmt: skip
IconName = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,31}$")]


class CategoryCreate(In):
    name: Short
    color_token: ColorToken | None = None
    icon: IconName | None = None


class CategoryOrderIn(In):
    """Every category id, in the new order (ids left out keep their place after these)."""

    ids: list[Annotated[str, StringConstraints(max_length=36)]] = Field(max_length=1000)


class CategoryUpdate(In):
    name: Short | None = None
    color_token: ColorToken | None = None
    icon: IconName | None = None

    @model_validator(mode="after")
    def _no_null_required(self) -> "CategoryUpdate":
        for name in ("name", "color_token"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class CategoryOut(Out):
    id: str
    name: str
    color_token: ColorToken
    icon: str | None
    position: int = 0
    created_at: UtcDt
    updated_at: UtcDt


# ---- reminders --------------------------------------------------------------------------
MAX_OFFSET_MINUTES = 60 * 24 * 365


class ReminderCreate(In):
    target_type: ReminderTarget
    target_id: str = Field(max_length=36)
    offset_minutes: int | None = Field(default=None, ge=0, le=MAX_OFFSET_MINUTES)
    remind_at: UtcDt | None = None

    @model_validator(mode="after")
    def _one_of(self) -> "ReminderCreate":
        if (self.offset_minutes is None) == (self.remind_at is None):
            raise ValueError("provide exactly one of offset_minutes or remind_at")
        return self


class ReminderUpdate(In):
    offset_minutes: int | None = Field(default=None, ge=0, le=MAX_OFFSET_MINUTES)
    remind_at: UtcDt | None = None

    @model_validator(mode="after")
    def _one_of(self) -> "ReminderUpdate":
        if (self.offset_minutes is None) == (self.remind_at is None):
            raise ValueError("provide exactly one of offset_minutes or remind_at")
        return self


class ReminderSnooze(In):
    minutes: int | None = Field(default=None, ge=1, le=60 * 24 * 14)
    until: UtcDt | None = None

    @model_validator(mode="after")
    def _one_of(self) -> "ReminderSnooze":
        if (self.minutes is None) == (self.until is None):
            raise ValueError("provide exactly one of minutes or until")
        return self


class ReminderOut(Out):
    id: str
    target_type: ReminderTarget
    target_id: str
    offset_minutes: int | None
    remind_at: UtcDt | None
    channel: str
    status: ReminderStatus
    snoozed_until: UtcDt | None
    dismissed_at: UtcDt | None
    trigger_at: UtcDt | None  # when it fires (None if its item or anchor no longer exists)
    created_at: UtcDt
    updated_at: UtcDt


class DueReminderOut(ReminderOut):
    due_at: UtcDt  # trigger_at, or snoozed_until if later
    title: str | None


class ReminderList(BaseModel):
    items: list[ReminderOut]
    total: int


class DueReminderList(BaseModel):
    until: UtcDt
    items: list[DueReminderOut]
    # True if a cap was hit (more than ``limit`` due, more than 20 reminders on one item, or the
    # scan limit): some due reminders are not listed.
    truncated: bool = False


# ---- scheduling suggestions -------------------------------------------------------------
class SuggestIn(In):
    task_id: str = Field(max_length=36)
    start: UtcDt | None = None  # default now; never earlier than now
    end: UtcDt | None = None  # default the task deadline; never later than the deadline
    remaining_minutes: int | None = Field(default=None, ge=1, le=60 * 24 * 30)
    min_session_minutes: int = Field(default=30, ge=5, le=240)
    max_session_minutes: int = Field(default=120, ge=5, le=480)
    buffer_minutes: int | None = Field(default=None, ge=0, le=240)
    slot_minutes: Slot | None = None
    preferred_time_of_day: TimeOfDay | None = None
    horizon_days: int = Field(default=14, ge=1, le=90)  # search window when there is no deadline

    @model_validator(mode="after")
    def _bounds(self) -> "SuggestIn":
        if self.max_session_minutes < self.min_session_minutes:
            raise ValueError("max_session_minutes must be at least min_session_minutes")
        if self.start and self.end and self.end <= self.start:
            raise ValueError("end must be after start")
        return self


class ProposalOut(BaseModel):
    start_at: UtcDt
    end_at: UtcDt
    minutes: int


class InfeasibilityOut(BaseModel):
    requested_minutes: int
    proposed_minutes: int
    shortfall_minutes: int
    available_minutes: int
    longest_block_minutes: int
    reasons: list[str]


class SuggestOut(BaseModel):
    task_id: str
    status: Literal["complete", "partial", "infeasible", "nothing_to_schedule"]
    estimated_minutes: int | None
    already_planned_minutes: int  # completed or still-planned sessions counted against the estimate
    remaining_minutes: int
    proposed_minutes: int
    slot_minutes: int
    window_start: UtcDt
    window_end: UtcDt
    deadline_at: UtcDt | None
    proposals: list[ProposalOut]
    infeasibility: InfeasibilityOut | None = None


class ConfirmSession(In):
    start_at: UtcDt
    end_at: UtcDt


class ConfirmIn(In):
    task_id: str = Field(max_length=36)
    sessions: list[ConfirmSession] = Field(min_length=1, max_length=50)


class ConfirmOut(BaseModel):
    created: list[SessionOut]


# ---- documents and imports --------------------------------------------------------------
class DocumentOut(Out):
    id: str
    filename: str
    mime: str
    size_bytes: int
    sha256: str
    page_count: int | None
    truncated: bool
    source_item_id: str | None
    created_at: UtcDt
    updated_at: UtcDt
    snippet: str | None = None  # search hit context; untrusted text, render as plain text


class DocumentDetail(DocumentOut):
    extracted_text: str  # untrusted imported text: render as plain text, never as HTML


class DocumentList(BaseModel):
    items: list[DocumentOut]
    total: int


class AdapterOut(BaseModel):
    kind: str
    display_name: str
    capabilities: list[str]
    extensions: list[str]


class AdaptersOut(BaseModel):
    max_upload_bytes: int
    adapters: list[AdapterOut]


class ImportTextIn(In):
    kind: Literal["manual", "pasted_text"] = "pasted_text"
    title: str | None = Field(default=None, max_length=200)
    text: str = Field(min_length=1, max_length=500_000)


class ImportUrlIn(In):
    url: str = Field(min_length=1, max_length=1000, description="https:// address of one page")


class ImportJobOut(Out):
    id: str
    adapter: str
    status: Literal["processing", "completed", "partial", "failed"]
    label: str
    size_bytes: int
    content_hash: str
    items_total: int
    items_created: int
    items_duplicate: int
    items_failed: int
    warnings: dict[str, int]
    result: dict[str, Any]  # ids only: documents, events, inbox
    error_code: str | None
    started_at: UtcDt
    finished_at: UtcDt | None


class ImportJobList(BaseModel):
    items: list[ImportJobOut]
    total: int


# ---- AI Inbox ---------------------------------------------------------------------------
InboxKind = Literal["task", "event", "note", "unclassified"]


class ProvenanceOut(BaseModel):
    source: str
    external_id: str | None
    content_hash: str
    imported_at: UtcDt
    processing_status: str
    job_id: str | None


class InboxOut(Out):
    id: str
    classification: InboxKind
    status: Literal["pending_review", "approved", "rejected"]
    title: str
    proposed_payload: dict[str, Any]  # untrusted text inside; render as plain text
    evidence: dict[str, Any]
    confidence: float | None
    document_id: str | None
    source_item_id: str | None
    provenance: ProvenanceOut | None
    resolved_entity: str | None
    resolved_id: str | None
    resolved_at: UtcDt | None
    created_at: UtcDt
    updated_at: UtcDt


class InboxList(BaseModel):
    items: list[InboxOut]
    total: int


class InboxEdit(In):
    classification: InboxKind | None = None
    payload: dict[str, Any] | None = None  # merged into the proposal; null removes a field


class InboxApproveIn(In):
    allow_conflict: bool = False


class InboxApproveOut(BaseModel):
    item: InboxOut
    created_entity: Literal["task", "event", "note"]
    created_id: str


# ---- data management --------------------------------------------------------------------
class BackupOut(BaseModel):
    name: str
    kind: Literal["backup", "pre-restore"]
    schema_version: str
    size_bytes: int
    created_at: UtcDt


class BackupList(BaseModel):
    items: list[BackupOut]


class RestoreIn(In):
    backup_name: str = Field(min_length=1, max_length=120)
    confirm: bool = False  # must be true: restoring replaces all current data


class RestoreOut(BaseModel):
    restored: str
    safety_backup: str
    schema_version: str


class DeleteAllIn(In):
    confirm_phrase: str = Field(max_length=100)
    # Default true: a backup holds all the data being deleted. ``pre-restore-*`` safety copies are
    # always deleted, whatever this says.
    delete_backups: bool = True


class DeleteAllOut(BaseModel):
    deleted_rows: dict[str, int]
    backups_deleted: int
    backups_kept: int = 0
    compaction: Literal["complete", "incomplete"] = "complete"  # incomplete: file may hold traces
    secrets_not_removed: int = 0  # keychain entries that could not be deleted (retried at start)


class InboxExtractOut(BaseModel):
    """Result of running ASTA extraction on one import job (proposals are ``pending_review``)."""

    job_id: str
    model: str
    items_processed: int
    chunks: int
    proposals_created: int
    duplicates: int
    irrelevant: int
    dropped: int
    errors: int
    truncated: bool


class TranscriptionOut(BaseModel):
    text: str
    language: Literal["auto", "en", "he", "ar"]
    audio_seconds: float
    duration_ms: int
    provider: str
    model: str | None = None


class SpeechStatusOut(BaseModel):
    stt: dict[str, Any]
    tts: dict[str, Any]


# ---- analytics (Phase 11) -----------------------------------------------------------------
class AnalyticsTasks(BaseModel):
    completed: int  # completed inside the window
    canceled: int  # canceled inside the window
    missed: int  # deadline inside the window and status missed
    due: int  # deadline inside the window (not canceled)


class AnalyticsTime(BaseModel):
    planned_minutes: int  # work sessions starting in the window, not canceled
    actual_minutes: int  # of those, completed
    missed_session_minutes: int
    planned_sessions: int
    completed_sessions: int
    missed_sessions: int
    canceled_sessions: int


class EstimateBucket(BaseModel):
    tasks: int
    estimated_minutes: int
    actual_minutes: int
    ratio: float | None  # actual / estimated
    verdict: Literal["under_estimated", "over_estimated", "accurate", "unknown"]


class EstimateCategory(EstimateBucket):
    category: str | None  # None: tasks without a category


class EstimateAccuracy(BaseModel):
    categories: list[EstimateCategory]
    overall: EstimateBucket
    without_sessions: int  # completed tasks with an estimate but no completed session


class AnalyticsDeadlines(BaseModel):
    met: int  # completed on or before the deadline
    completed_late: int
    missed: int  # status missed (not completed)
    open: int  # not completed yet, deadline not yet missed
    total: int


class HourBucket(BaseModel):
    hour: int  # local hour of day, 0-23
    work_minutes: int
    event_minutes: int
    total_minutes: int


class BusiestHours(BaseModel):
    hours: list[HourBucket]  # always 24 entries
    top: list[int]  # up to 3 busiest local hours


class AnalyticsStreaks(BaseModel):
    current_days: int
    longest_days: int
    as_of: date_type  # local day the current streak is measured at


class DailyPoint(BaseModel):
    day: date_type  # local day
    planned_minutes: int  # work sessions that start that day, not canceled
    actual_minutes: int  # of those, completed
    tasks_completed: int


class CategoryTime(BaseModel):
    category: str | None  # None: tasks without a category
    minutes: int  # completed work-session minutes
    tasks_completed: int


class AnalyticsSummary(BaseModel):
    range: Literal["day", "week", "month", "quarter"]
    date: date_type  # first local day of the window
    days: int
    start_at: UtcDt
    end_at: UtcDt
    timezone: str
    week_start: str
    tasks: AnalyticsTasks
    time: AnalyticsTime
    estimate_accuracy: EstimateAccuracy
    deadlines: AnalyticsDeadlines
    busiest_hours: BusiestHours
    daily: list[DailyPoint]  # one entry per local day of the window
    categories: list[CategoryTime]
    streaks: AnalyticsStreaks
