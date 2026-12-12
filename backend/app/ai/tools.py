"""Production ASTA tool registry (ADR-0007, R-107..R-109).

Every tool: typed pydantic arguments, a risk tier, a handler that calls an injected service port.
There is no shell, file-system, network-fetch, source-code or generic-execute tool, and the
registry refuses to register names that look like one. New tools need a security-reviewer review.

Policy (``needs_confirmation``):
  * tier ``important``                      -> always needs user confirmation;
  * any non-read tool in a *tainted* turn   -> needs confirmation (the call may have been
    influenced by imported or stored text, which is untrusted);
  * tier ``read`` / ``low`` in a clean turn -> runs directly (and is audited).
A call that needs confirmation is never executed; a ``PendingAction`` is returned instead.
"""

from __future__ import annotations

import contextlib
import json
import re
import threading
import time
import uuid
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Annotated, Any, Literal, Protocol
from zoneinfo import ZoneInfo

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    model_validator,
)

from app.ai.prompts import ImportedText, untrusted_block
from app.ai.services import AstaServices
from app.ai.types import ToolCall, ToolDef
from app.context import TOOL_CALL_ID

MAX_RESULT_CHARS = 6000


class RiskTier(StrEnum):
    READ = "read"  # no side effects: runs automatically
    LOW = "low"  # small, easily reversible additions: runs automatically in a clean turn
    IMPORTANT = "important"  # changes/deletes/bulk: always confirmed by the user


class Args(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


Priority = Literal["low", "medium", "high", "urgent"]
Title = Field(min_length=1, max_length=200)


# --- argument models -------------------------------------------------------------------------
class ListTasksArgs(Args):
    status: Literal["pending", "in_progress", "completed", "missed", "canceled"] | None = None
    due_start: AwareDatetime | None = None
    due_end: AwareDatetime | None = None
    limit: int = Field(default=50, ge=1, le=100)


class ListCalendarArgs(Args):
    start: AwareDatetime
    end: AwareDatetime


class FindFreeTimeArgs(Args):
    duration_minutes: int = Field(ge=5, le=720)
    start: AwareDatetime
    end: AwareDatetime
    limit: int = Field(default=5, ge=1, le=20)


class SearchNotesArgs(Args):
    query: str = Field(min_length=1, max_length=200)
    limit: int = Field(default=5, ge=1, le=20)


class GetNoteArgs(Args):
    note_id: uuid.UUID


class SearchMemoryArgs(Args):
    query: str = Field(default="", max_length=300)  # empty = the most recent memories
    limit: int = Field(default=5, ge=1, le=20)


Repeat = Literal["daily", "weekly", "monthly", "yearly"]


class RepeatMixin(Args):
    """A repeating item: every day/week/month/year (every N with repeat_every)."""

    repeat: Repeat | None = None
    repeat_every: int = Field(default=1, ge=1, le=365)
    repeat_until: AwareDatetime | None = None  # last day it may repeat; empty = no end
    # Weekly only: the weekdays it happens on, for example ["MO", "TU"]. Empty = the start day.
    repeat_days: list[Literal["MO", "TU", "WE", "TH", "FR", "SA", "SU"]] = Field(
        default_factory=list, max_length=7
    )


def rrule_for(a: RepeatMixin) -> str | None:
    if a.repeat is None:
        return None
    parts = [f"FREQ={a.repeat.upper()}"]
    if a.repeat_every > 1:
        parts.append(f"INTERVAL={a.repeat_every}")
    if a.repeat == "weekly" and a.repeat_days:
        parts.append("BYDAY=" + ",".join(dict.fromkeys(a.repeat_days)))
    if a.repeat_until is not None:
        parts.append("UNTIL=" + a.repeat_until.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ"))
    return ";".join(parts)


def _repeat_text(a: RepeatMixin) -> str:
    if a.repeat is None:
        return ""
    every = {"daily": "day", "weekly": "week", "monthly": "month", "yearly": "year"}[a.repeat]
    when = f"every {every}" if a.repeat_every == 1 else f"every {a.repeat_every} {every}s"
    until = f" until {a.repeat_until.date().isoformat()}" if a.repeat_until else ""
    weekly = a.repeat == "weekly" and a.repeat_days
    days = f" on {', '.join(dict.fromkeys(a.repeat_days))}" if weekly else ""
    return f", repeats {when}{days}{until}"


class CreateTaskArgs(RepeatMixin):
    title: str = Title
    description: str | None = Field(default=None, max_length=4000)
    deadline_at: AwareDatetime | None = None
    priority: Priority = "medium"
    kind: Literal["task", "assignment"] = "task"
    category: str | None = Field(default=None, max_length=60)


class CreateNoteArgs(Args):
    title: str = Title
    body: str = Field(default="", max_length=20000)
    folder: str | None = Field(default=None, max_length=80)
    tags: list[Annotated[str, StringConstraints(max_length=40)]] = Field(
        default_factory=list, max_length=10
    )


class RememberArgs(Args):
    text: str = Field(min_length=1, max_length=500)
    kind: Literal["preference", "pattern", "document_knowledge", "duration_history"] = "preference"


class UpdateTaskArgs(Args):
    task_id: uuid.UUID
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    deadline_at: AwareDatetime | None = None
    priority: Priority | None = None


class SetTaskStatusArgs(Args):
    task_id: uuid.UUID
    to: Literal["pending", "in_progress", "completed", "canceled"]  # never "missed" (system only)


class DeleteTaskArgs(Args):
    task_id: uuid.UUID


class CreateEventArgs(RepeatMixin):
    title: str = Title
    start_at: AwareDatetime
    end_at: AwareDatetime | None = None  # default: start + duration_minutes
    duration_minutes: int = Field(default=60, ge=5, le=1440)
    location: str | None = Field(default=None, max_length=200)
    is_fixed: bool = True


class ScheduleWorkSessionArgs(Args):
    task_id: uuid.UUID
    start_at: AwareDatetime
    end_at: AwareDatetime


class MoveWorkSessionArgs(Args):
    session_id: uuid.UUID
    start_at: AwareDatetime
    end_at: AwareDatetime


class BulkMoveDeadlinesArgs(Args):
    task_ids: list[uuid.UUID] = Field(min_length=1, max_length=50)
    deadline_at: AwareDatetime


class ForgetMemoryArgs(Args):
    memory_id: str | None = Field(default=None, min_length=1, max_length=64)
    about: str | None = Field(
        default=None,
        min_length=1,
        max_length=200,
        description="Words from the memory to forget, when its id is not known",
    )

    @model_validator(mode="after")
    def _one_of(self) -> ForgetMemoryArgs:
        if not (self.memory_id or self.about):
            raise ValueError("Give memory_id or about.")
        return self


class FindEventsArgs(Args):
    query: str = Field(min_length=1, max_length=200)  # words from the title
    limit: int = Field(default=10, ge=1, le=20)


class DeleteEventArgs(Args):
    event_id: uuid.UUID


class DeleteNoteArgs(Args):
    note_id: uuid.UUID


# --- tool definition -------------------------------------------------------------------------
@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    args: type[Args]
    tier: RiskTier
    handler: Callable[..., Any]  # (services, args) or (services, args, ExecContext) if contextual
    summary: Callable[[Any], str]
    returns_untrusted: bool = False  # result may contain stored/imported text -> taints the turn
    contextual: bool = False  # handler also receives the ExecContext (provenance)
    # Read-only description with resolved target titles, shown in the confirmation.
    describe: Callable[[AstaServices, Any], tuple[str, list[str]]] | None = None


_FORBIDDEN = re.compile(
    r"shell|exec|eval|subprocess|command|file|fs_|path|fetch|http|url|download|source_code|"
    r"claude|sql|python|script|code",
    re.I,
)


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, Tool] = {}

    def register(self, tool: Tool) -> None:
        if _FORBIDDEN.search(tool.name):
            raise ValueError(f"Tool name '{tool.name}' is not allowed in production ASTA.")
        if tool.name in self._tools:
            raise ValueError(f"Duplicate tool '{tool.name}'.")
        self._tools[tool.name] = tool

    def get(self, name: str) -> Tool | None:
        return self._tools.get(name)

    def names(self) -> list[str]:
        return sorted(self._tools)

    def __iter__(self):  # type: ignore[no-untyped-def]
        return iter(self._tools.values())

    def definitions(self) -> list[ToolDef]:
        defs = []
        for t in self._tools.values():
            schema = t.args.model_json_schema()
            schema.pop("title", None)
            defs.append(ToolDef(t.name, t.description, schema))
        return defs


IMPORTANT_CHANGE = "important_change"
DERIVED = "derived_from_imported_content"


def confirmation_reasons(tool: Tool, *, tainted: bool) -> list[str]:
    """All reasons a confirmation is required (the UI flags imported origin separately)."""
    reasons: list[str] = []
    if tool.tier is RiskTier.IMPORTANT:
        reasons.append(IMPORTANT_CHANGE)
    if tainted and tool.tier is not RiskTier.READ:
        reasons.append(DERIVED)
    return reasons


def needs_confirmation(tool: Tool, *, tainted: bool) -> str | None:
    """The first reason a confirmation is required, or None."""
    reasons = confirmation_reasons(tool, tainted=tainted)
    return reasons[0] if reasons else None


# --- pending confirmations -------------------------------------------------------------------
ANY_CONVERSATION: Any = object()  # "do not check the conversation" (internal callers only)


class PendingQueueFull(Exception):
    """Too many unconfirmed actions; nothing is evicted silently."""


@dataclass(frozen=True)
class PendingAction:
    id: str
    tool: str
    tier: str
    arguments: dict[str, Any]
    summary: str
    reason: str  # the first reason (kept for compatibility)
    created_at: datetime
    expires_at: datetime
    reasons: tuple[str, ...] = ()
    targets: tuple[str, ...] = ()  # titles of the affected items (read-only lookup)
    conversation_id: str | None = None

    def public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "tool": self.tool,
            "tier": self.tier,
            "arguments": self.arguments,
            "summary": self.summary,
            "reason": self.reason,
            "reasons": list(self.reasons or (self.reason,)),
            "from_imported_content": DERIVED in (self.reasons or (self.reason,)),
            "targets": list(self.targets),
            "conversation_id": self.conversation_id,
            "created_at": self.created_at.isoformat().replace("+00:00", "Z"),
            "expires_at": self.expires_at.isoformat().replace("+00:00", "Z"),
        }


class PendingStore(Protocol):
    def add(
        self,
        tool: Tool,
        arguments: dict[str, Any],
        summary: str,
        reasons: tuple[str, ...],
        *,
        conversation_id: str | None = None,
        targets: tuple[str, ...] = (),
    ) -> PendingAction: ...

    def pop(
        self, pending_id: str, *, conversation_id: Any = ANY_CONVERSATION
    ) -> PendingAction | None: ...

    def list(self) -> list[PendingAction]: ...


MAX_PENDING_PER_CONVERSATION = 10
MAX_TOOL_CALLS_PER_MINUTE = 30  # per conversation, across turns (finding 9)


def conversation_matches(p_conv: str | None, asked: Any) -> bool:
    """A pending action bound to a conversation may only be taken by that conversation."""
    return asked is ANY_CONVERSATION or p_conv is None or p_conv == asked


class InMemoryPendingStore:
    def __init__(
        self,
        ttl: timedelta = timedelta(minutes=15),
        max_items: int = 50,
        max_per_conversation: int = MAX_PENDING_PER_CONVERSATION,
    ) -> None:
        self._items: dict[str, PendingAction] = {}
        self._ttl = ttl
        self._max = max_items
        self._max_conv = max_per_conversation
        self._lock = threading.Lock()

    def _purge(self, now: datetime) -> None:
        for k in [k for k, v in self._items.items() if v.expires_at <= now]:
            del self._items[k]

    def add(
        self,
        tool: Tool,
        arguments: dict[str, Any],
        summary: str,
        reasons: tuple[str, ...],
        *,
        conversation_id: str | None = None,
        targets: tuple[str, ...] = (),
    ) -> PendingAction:
        now = datetime.now(UTC)
        with self._lock:
            self._purge(now)
            if len(self._items) >= self._max:
                raise PendingQueueFull
            if (
                conversation_id is not None
                and sum(1 for v in self._items.values() if v.conversation_id == conversation_id)
                >= self._max_conv
            ):
                raise PendingQueueFull
            p = PendingAction(
                str(uuid.uuid4()),
                tool.name,
                tool.tier.value,
                arguments,
                summary,
                reasons[0],
                now,
                now + self._ttl,
                reasons,
                targets,
                conversation_id,
            )
            self._items[p.id] = p
            return p

    def pop(
        self, pending_id: str, *, conversation_id: Any = ANY_CONVERSATION
    ) -> PendingAction | None:
        with self._lock:
            self._purge(datetime.now(UTC))
            p = self._items.get(pending_id)
            if p is None or not conversation_matches(p.conversation_id, conversation_id):
                return None  # a mismatch does not consume the pending action
            return self._items.pop(pending_id)

    def list(self) -> list[PendingAction]:
        with self._lock:
            self._purge(datetime.now(UTC))
            return sorted(self._items.values(), key=lambda p: p.created_at)


# --- execution -------------------------------------------------------------------------------
@dataclass(frozen=True)
class ExecContext:
    """Provenance of one execution: handlers that store data use it to label the origin."""

    tainted: bool
    confirmed: bool = False
    conversation_id: str | None = None
    pending_id: str | None = None  # links a confirmed execution to its pending row (finding 4)


# Fixed, user-safe messages by error code. Service exception text is never forwarded: it can
# contain stored or imported text (titles, file names) and would flow back into the model.
FIXED_ERRORS: dict[str, str] = {
    "not_found": "The item was not found.",
    "schedule_conflict": "The time overlaps a fixed event or work session. Nothing changed.",
    "invalid_transition": "That status change is not allowed from the current status.",
    "validation_error": "The values were not valid. Nothing changed.",
    "invalid_recurrence": "The recurrence rule is not valid.",
    "task_has_subtasks": "The task has subtasks; it was not deleted.",
    "task_not_schedulable": "That task is completed or canceled and cannot be scheduled.",
    "confirmation_required": "This needs the user's confirmation.",
    "conflict": "The change conflicts with the current data.",
    "memory_sensitive": (
        "Not saved: passwords, PINs, card numbers and other secrets are never kept as memories. "
        "Tell the user it was not saved and that secrets belong in a password manager."
    ),
    "memory_not_lasting": (
        "Not saved: memories are for lasting facts, and this one is only about today or right now. "
        "Tell the user; offer a task, note or event instead."
    ),
}
GENERIC_ERROR = ("action_failed", "The action could not be completed.")


def safe_error(exc: Exception) -> tuple[str, str]:
    code = getattr(exc, "code", None)
    if isinstance(code, str) and code in FIXED_ERRORS:
        return code, FIXED_ERRORS[code]
    if isinstance(exc, ValueError):
        return "validation_error", FIXED_ERRORS["validation_error"]
    return GENERIC_ERROR


@dataclass(frozen=True)
class ToolOutcome:
    status: Literal["executed", "pending_confirmation", "error"]
    tool: str
    result: Any = None
    pending: PendingAction | None = None
    error_code: str | None = None
    error_message: str | None = None
    untrusted: bool = False

    def for_model(self, max_chars: int | None = None, timezone: str | None = None) -> str:
        """JSON string handed back to the model (truncated; stored text is a delimited block).

        ``max_chars`` lets the orchestrator shrink a result so the prompt still fits the
        context window (finding 1); the result is never longer than ``MAX_RESULT_CHARS``.
        With ``timezone``, times in the result are given in that zone (see ``localize_times``)."""
        cap = MAX_RESULT_CHARS if max_chars is None else max(0, min(MAX_RESULT_CHARS, max_chars))
        if self.status == "pending_confirmation":
            body: dict[str, Any] = {
                "status": "pending_confirmation",
                "note": "NOT executed. The user must confirm it in the app. Tell the user this.",
            }
        elif self.status == "error":
            body = {"status": "error", "code": self.error_code, "message": self.error_message}
        else:
            result = to_jsonable(self.result)
            if timezone:
                with contextlib.suppress(KeyError, ValueError):  # unknown zone name: keep UTC
                    result = localize_times(result, ZoneInfo(timezone))
            body = {"status": "ok", "result": result}
        text = json.dumps(body, ensure_ascii=False, default=str)
        if len(text) > cap:
            text = json.dumps(
                {"status": body["status"], "truncated": True, "partial": text[:cap]},
                ensure_ascii=False,
            )
        if self.untrusted and self.status == "executed":
            # Same nonce delimiters and defanging as every other untrusted block.
            return untrusted_block(ImportedText(f"tool:{self.tool}", "tool result", text))
        return text


_UTC_ISO = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]00:00)$")


def localize_times(value: Any, zone: ZoneInfo) -> Any:
    """Every instant in a tool result, in the user's time zone with its offset.

    Services return UTC ("...Z"); a small model reads those times as-is and tells the user
    "13:00 UTC" for a 15:00 local event. Converting before the model sees them avoids that."""
    if isinstance(value, dict):
        return {k: localize_times(v, zone) for k, v in value.items()}
    if isinstance(value, list):
        return [localize_times(v, zone) for v in value]
    if isinstance(value, datetime) and value.tzinfo is not None:
        return value.astimezone(zone).isoformat()
    if isinstance(value, str) and _UTC_ISO.match(value):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(zone).isoformat()
        except ValueError:
            return value
    return value


# ---- remember: what is never kept, and replacing an older fact about the same thing ----------
_SENSITIVE = re.compile(
    r"pass\s?words?|passcode|passwd|\bpins?\b|pin code|\bcvv\b|\bcvc\b|security code|\botp\b|"
    r"one[- ]time code|card number|account number|\biban\b|social security|\bssn\b|api key|"
    r"secret key|access token|סיסמ|קוד סודי|קוד אישי|מספר כרטיס|كلمة السر|كلمة المرور|الرقم السري|"
    r"(?:\d[ -]?){13,19}",
    re.IGNORECASE,
)
_NOT_LASTING = re.compile(
    r"\b(today|tonight|right now|this morning|this afternoon|this evening|at the moment)\b|"
    r"(?:^|\s)(היום|הערב|עכשיו|כרגע)(?:\s|$|[.,!?])|(?:^|\s)(اليوم|الليلة|الآن)(?:\s|$|[.,!?])",
    re.IGNORECASE,
)
# "<subject> is <value>": the subject names one thing (a name, a number, a favourite ...).
_FACT = re.compile(r"^(?P<subject>.{2,80}?)\s+(?:is|are|was|הוא|היא|هو|هي)\s+\S", re.IGNORECASE)
_SUBJECT_LEAD = re.compile(r"^(?:(?:the|my|user'?s|the user'?s|your)\s+)+", re.IGNORECASE)


_PERSON = {"user", "the user", "i", "me", "he", "she", "they", "we", "it", "this", "that", "there"}
_PERSON |= {"אני", "המשתמש", "המשתמשת", "הוא", "היא", "أنا", "المستخدم", "هو", "هي"}


_SINGLE_VALUED = {"birthday", "age", "address", "email", "phone", "major", "job", "timezone"}


class MemoryRefused(ValueError):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def memory_subject(text: str) -> str | None:
    """'My sister's name is Dana' and 'The user's sister's name is Maya' -> "sister's name"."""
    m = _FACT.match(text.strip())
    if not m:
        return None
    subject = _SUBJECT_LEAD.sub("", m.group("subject").strip().lower()).strip()
    # "The user is a student" / "The user is allergic to ...": a person, not one attribute.
    if subject in _PERSON or len(subject) < 3:
        return None
    # One attribute ("sister's name", "favorite food", "birthday"), not a description of
    # someone ("my sister is a doctor" and "my sister is 25" can both be true).
    if len(subject.split()) < 2 and subject not in _SINGLE_VALUED:
        return None
    return subject


def check_memory_text(text: str) -> None:
    """Secrets and short-lived facts are never stored (raises MemoryRefused)."""
    if _SENSITIVE.search(text):
        raise MemoryRefused("memory_sensitive")
    if _NOT_LASTING.search(text):
        raise MemoryRefused("memory_not_lasting")


def _remember(s: AstaServices, a: RememberArgs, c: Any) -> Any:
    """Store a fact. A newer fact about the same subject ("sister's name is ...") replaces the
    older one instead of keeping both. Imported content never replaces the user's memories."""
    check_memory_text(a.text)
    origin = "imported" if c.tainted else "user"  # typed by the user this turn
    subject = memory_subject(a.text)
    if subject and not c.tainted:
        lister = getattr(s.memory, "list", None)
        for old in lister(limit=500) if callable(lister) else []:
            if old.origin != "imported" and memory_subject(old.text) == subject:
                if old.text.strip() == a.text.strip():
                    return {"status": "already_known", "id": old.id, "text": old.text}
                updated = s.memory.update(old.id, text=a.text)
                if updated is not None:
                    return {
                        "status": "replaced",
                        "id": old.id,
                        "previous_text": old.text,
                        "text": a.text,
                    }
    return s.memory.add(kind=a.kind, text=a.text, source="asta_chat", origin=origin)


def to_jsonable(value: Any) -> Any:
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    if isinstance(value, dict):
        return {k: to_jsonable(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [to_jsonable(v) for v in value]
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def _json_args(model: Args) -> dict[str, Any]:
    return model.model_dump(mode="json", exclude_none=True)


class ToolExecutor:
    def __init__(
        self, registry: ToolRegistry, services: AstaServices, pending: PendingStore
    ) -> None:
        self.registry = registry
        self.services = services
        self.pending = pending
        self.max_calls_per_minute = MAX_TOOL_CALLS_PER_MINUTE
        self._recent: dict[str, deque[float]] = {}
        self._rate_lock = threading.Lock()

    def _rate_limited(self, conversation_id: str | None) -> bool:
        """Sliding one-minute window per conversation; counts every attempted call."""
        key = conversation_id or "-"
        now = time.monotonic()
        with self._rate_lock:
            if len(self._recent) > 1000:  # forget conversations that have gone quiet
                self._recent = {k: v for k, v in self._recent.items() if v and now - v[-1] < 60}
            q = self._recent.setdefault(key, deque())
            while q and now - q[0] >= 60:
                q.popleft()
            if len(q) >= self.max_calls_per_minute:
                return True
            q.append(now)
            return False

    def _audit(self, tool: Tool | None, name: str, status: str, detail: dict[str, Any]) -> None:
        audit = getattr(self.services, "audit", None)
        if audit is None:
            return
        audit.record(
            action=f"asta.tool.{status}",
            tool=name if tool else "unknown",  # model-chosen names are never recorded
            tier=tool.tier.value if tool else "unknown",
            status=status,
            detail=detail,
        )

    def describe(self, tool: Tool, args: Args) -> tuple[str, tuple[str, ...]]:
        """Human summary with resolved target titles (read-only lookups; never raises)."""
        if tool.describe is not None:
            try:
                summary, targets = tool.describe(self.services, args)
                return summary, tuple(targets)
            except Exception:  # noqa: BLE001, S110  (a failed lookup must not block confirming)
                pass
        return tool.summary(args), ()

    def run(
        self, call: ToolCall, *, tainted: bool, conversation_id: str | None = None
    ) -> ToolOutcome:
        if self._rate_limited(conversation_id):
            self._audit(None, "unknown", "rejected", {"reason": "rate_limited"})
            return ToolOutcome(
                "error",
                "unknown",
                error_code="rate_limited",
                error_message="Too many tool calls in a short time. Try again in a minute.",
            )
        tool = self.registry.get(call.name)
        if tool is None:
            self._audit(None, "unknown", "rejected", {"reason": "unknown_tool"})
            return ToolOutcome(
                "error", "unknown", error_code="unknown_tool", error_message="No such tool."
            )
        try:
            args = tool.args.model_validate(call.arguments)
        except ValidationError as exc:
            declared = set(tool.args.model_fields)
            errs = exc.errors()
            fields = sorted(
                {str(e["loc"][0]) for e in errs if e["loc"] and e["loc"][0] in declared}
            )
            unknown = sum(1 for e in errs if e["type"] == "extra_forbidden")
            self._audit(
                tool,
                tool.name,
                "rejected",
                {"reason": "invalid_arguments", "fields": fields, "unknown_fields": unknown},
            )
            msg = "Invalid arguments" + (f" for: {', '.join(fields)}." if fields else ".")
            return ToolOutcome(
                "error", tool.name, error_code="invalid_arguments", error_message=msg
            )
        reasons = confirmation_reasons(tool, tainted=tainted)
        if reasons:
            summary, targets = self.describe(tool, args)
            try:
                p = self.pending.add(
                    tool,
                    _json_args(args),
                    summary,
                    tuple(reasons),
                    conversation_id=conversation_id,
                    targets=targets,
                )
            except PendingQueueFull:
                self._audit(tool, tool.name, "rejected", {"reason": "pending_queue_full"})
                return ToolOutcome(
                    "error",
                    tool.name,
                    error_code="pending_queue_full",
                    error_message="Too many actions are waiting for confirmation. Ask the user "
                    "to confirm or cancel some first.",
                )
            self._audit(
                tool,
                tool.name,
                "pending",
                {"pending_id": p.id, "reasons": reasons, "fields": sorted(p.arguments)},
            )
            return ToolOutcome("pending_confirmation", tool.name, pending=p)
        return self._execute(
            tool, args, ExecContext(tainted=tainted, conversation_id=conversation_id)
        )

    def _execute(self, tool: Tool, args: Args, ctx: ExecContext) -> ToolOutcome:
        # Service audit rows written during this call carry the tool call id (the pending id for
        # a confirmed action), so the audit trail links back to the confirmation (R-207).
        call_id = ctx.pending_id or uuid.uuid4().hex
        token = TOOL_CALL_ID.set(call_id)
        try:
            result = (
                tool.handler(self.services, args, ctx)  # type: ignore[call-arg]
                if tool.contextual
                else tool.handler(self.services, args)
            )
        except Exception as exc:  # noqa: BLE001  (service errors are reported, never raised to the model)
            code, msg = safe_error(exc)
            detail: dict[str, Any] = {
                "code": code,
                "confirmed": ctx.confirmed,
                "tool_call_id": call_id,
            }
            if ctx.pending_id:
                detail["pending_id"] = ctx.pending_id
            self._audit(tool, tool.name, "failed", detail)
            return ToolOutcome("error", tool.name, error_code=code, error_message=msg)
        finally:
            TOOL_CALL_ID.reset(token)
        detail = {
            "confirmed": ctx.confirmed,
            "fields": sorted(_json_args(args)),
            "tool_call_id": call_id,
        }
        if ctx.pending_id:
            detail["pending_id"] = ctx.pending_id
        self._audit(tool, tool.name, "executed", detail)
        return ToolOutcome("executed", tool.name, result=result, untrusted=tool.returns_untrusted)

    def confirm(
        self, pending_id: str, conversation_id: Any = ANY_CONVERSATION
    ) -> ToolOutcome | None:
        """Run a confirmed action. The HTTP router always passes the caller's conversation id;
        a pending action bound to another conversation is not found (and not consumed)."""
        p = self.pending.pop(pending_id, conversation_id=conversation_id)
        if p is None:
            return None
        tool = self.registry.get(p.tool)
        if tool is None:
            return ToolOutcome(
                "error", "unknown", error_code="unknown_tool", error_message="No such tool."
            )
        try:
            args = tool.args.model_validate(p.arguments)  # re-validate; never trust stored shape
        except ValidationError:
            return ToolOutcome(
                "error",
                tool.name,
                error_code="invalid_arguments",
                error_message="Stored arguments are no longer valid.",
            )
        # An action that was derived from imported content stays tainted after confirmation:
        # what it stores (for example a memory) is labelled as imported, not as user-typed.
        tainted = DERIVED in (p.reasons or (p.reason,))
        return self._execute(
            tool,
            args,
            ExecContext(
                tainted=tainted,
                confirmed=True,
                conversation_id=p.conversation_id,
                pending_id=p.id,
            ),
        )

    def cancel(self, pending_id: str, conversation_id: Any = ANY_CONVERSATION) -> bool:
        p = self.pending.pop(pending_id, conversation_id=conversation_id)
        if p is None:
            return False
        tool = self.registry.get(p.tool)
        self._audit(tool, p.tool, "canceled", {"pending_id": p.id})
        return True


# --- summaries (read-only lookups of the targets) ---------------------------------------------
def _q(text: Any, limit: int = 120) -> str:
    s = " ".join(str(text or "").split())
    return f'"{s[:limit]}{"…" if len(s) > limit else ""}"'


def _get(port: Any, method: str, ident: str) -> dict[str, Any]:
    out = getattr(port, method)(ident)
    return out if isinstance(out, dict) else {}


def _task_title(s: AstaServices, task_id: Any) -> str:
    return _q(_get(s.tasks, "get_task", str(task_id)).get("title") or "unknown task")


def _describe_update(s: AstaServices, a: UpdateTaskArgs) -> tuple[str, list[str]]:
    cur = _get(s.tasks, "get_task", str(a.task_id))
    parts = []
    for field in ("title", "description", "deadline_at", "priority"):
        new = getattr(a, field)
        if new is None:
            continue
        new_s = new.isoformat() if isinstance(new, datetime) else str(new)
        parts.append(f"{field}: {_q(cur.get(field), 80)} -> {_q(new_s, 80)}")
    return f"Update task {_q(cur.get('title'))}: " + "; ".join(parts), [str(cur.get("title"))]


def _describe_status(s: AstaServices, a: SetTaskStatusArgs) -> tuple[str, list[str]]:
    cur = _get(s.tasks, "get_task", str(a.task_id))
    return (
        f"Set task {_q(cur.get('title'))} from {cur.get('status', '?')} to {a.to}",
        [str(cur.get("title"))],
    )


def _describe_delete_task(s: AstaServices, a: DeleteTaskArgs) -> tuple[str, list[str]]:
    cur = _get(s.tasks, "get_task", str(a.task_id))
    return (
        f"Delete task {_q(cur.get('title'))} (status {cur.get('status', '?')}) "
        "and all of its work sessions",
        [str(cur.get("title"))],
    )


def _describe_delete_event(s: AstaServices, a: DeleteEventArgs) -> tuple[str, list[str]]:
    cur = _get(s.events, "get_event", str(a.event_id))
    when = f" on {cur.get('start_at')}" if cur.get("start_at") else ""
    repeats = " (all its repeats)" if cur.get("repeats") else ""
    return (
        f"Delete event {_q(cur.get('title') or 'unknown event')}{when}{repeats}",
        [str(cur.get("title"))],
    )


def _describe_delete_note(s: AstaServices, a: DeleteNoteArgs) -> tuple[str, list[str]]:
    cur = _get(s.notes, "get_note", str(a.note_id))
    return f"Delete note {_q(cur.get('title') or 'unknown note')}", [str(cur.get("title"))]


def _describe_schedule(s: AstaServices, a: ScheduleWorkSessionArgs) -> tuple[str, list[str]]:
    title = _task_title(s, a.task_id)
    return f"Schedule work on {title}: {a.start_at.isoformat()} to {a.end_at.isoformat()}", [title]


def _describe_move(s: AstaServices, a: MoveWorkSessionArgs) -> tuple[str, list[str]]:
    cur = _get(s.sessions, "get_session", str(a.session_id))
    title = _q(cur.get("task_title") or "unknown task")
    old = f"{cur.get('start_at', '?')} to {cur.get('end_at', '?')}"
    return (
        f"Move a work session of {title} from {old} to "
        f"{a.start_at.isoformat()} to {a.end_at.isoformat()}",
        [title],
    )


def _describe_bulk(s: AstaServices, a: BulkMoveDeadlinesArgs) -> tuple[str, list[str]]:
    titles = []
    for tid in a.task_ids:
        cur = _get(s.tasks, "get_task", str(tid))
        titles.append(
            f"{_q(cur.get('title') or 'unknown task', 60)} (now {cur.get('deadline_at') or 'none'})"
        )
    shown = titles[:10]
    more = f" and {len(titles) - 10} more" if len(titles) > 10 else ""
    return (
        f"Move the deadline of {len(titles)} tasks to {a.deadline_at.isoformat()}: "
        + ", ".join(shown)
        + more,
        titles,
    )


def _memory_to_forget(s: AstaServices, a: ForgetMemoryArgs) -> Any:
    """The memory the user means: by id, else the best match for the words (or for an id the
    model invented). The confirmation card shows this exact text before anything is deleted."""
    if a.memory_id:
        item = s.memory.get(a.memory_id)
        if item is not None:
            return item
    query = a.about or a.memory_id or ""
    found = s.memory.search(query, k=1, token_budget=2000) if query else []
    return found[0] if found else None


def _describe_forget(s: AstaServices, a: ForgetMemoryArgs) -> tuple[str, list[str]]:
    item = _memory_to_forget(s, a)
    if item is None:
        what = a.about or a.memory_id or ""
        return f"Forget memory {_q(what, 200)} (no matching memory found)", [str(what)]
    return f"Forget memory {_q(item.text, 500)}", [str(item.text)]


def _forget(s: AstaServices, a: ForgetMemoryArgs) -> dict[str, Any]:
    item = _memory_to_forget(s, a)
    if item is None:
        raise MemoryRefused("not_found")
    return {"deleted": s.memory.delete(item.id), "text": item.text}


# --- handlers (each calls exactly one service port method) ------------------------------------
def _event_end(a: CreateEventArgs) -> datetime:
    return a.end_at or a.start_at + timedelta(minutes=a.duration_minutes)


def _recent_memories(s: AstaServices, n: int) -> list[Any]:
    lister = getattr(s.memory, "list", None)
    return list(lister(limit=n)) if callable(lister) else []


def build_default_registry() -> ToolRegistry:
    r = ToolRegistry()
    R, L, I = RiskTier.READ, RiskTier.LOW, RiskTier.IMPORTANT  # noqa: E741

    r.register(
        Tool(
            "list_tasks",
            "List the user's tasks, optionally by status or deadline range.",
            ListTasksArgs,
            R,
            lambda s, a: s.tasks.list_tasks(
                status=a.status, due_start=a.due_start, due_end=a.due_end, limit=a.limit
            ),
            lambda a: "List tasks",
            returns_untrusted=True,
        )
    )
    r.register(
        Tool(
            "list_calendar",
            "List calendar items (events, work sessions, deadlines) in a time range.",
            ListCalendarArgs,
            R,
            lambda s, a: s.events.list_calendar(start=a.start, end=a.end),
            lambda a: "Read calendar",
            returns_untrusted=True,
        )
    )
    r.register(
        Tool(
            "find_events",
            "Find calendar events by words in their title (to get the id to delete or change).",
            FindEventsArgs,
            R,
            lambda s, a: s.events.find_events(query=a.query, limit=a.limit),
            lambda a: "Find events",
            returns_untrusted=True,
        )
    )
    r.register(
        Tool(
            "find_free_time",
            "Find free time slots of a given length in a range. Reports if impossible.",
            FindFreeTimeArgs,
            R,
            lambda s, a: s.scheduling.find_free_time(
                duration_minutes=a.duration_minutes, start=a.start, end=a.end, limit=a.limit
            ),
            lambda a: "Find free time",
        )
    )
    r.register(
        Tool(
            "search_notes",
            "Search the user's notes by keywords.",
            SearchNotesArgs,
            R,
            lambda s, a: s.notes.search_notes(query=a.query, limit=a.limit),
            lambda a: "Search notes",
            returns_untrusted=True,
        )
    )
    r.register(
        Tool(
            "get_note",
            "Read one note by id.",
            GetNoteArgs,
            R,
            lambda s, a: s.notes.get_note(str(a.note_id)),
            lambda a: "Read note",
            returns_untrusted=True,
        )
    )
    r.register(
        Tool(
            "search_memory",
            "Search what ASTA remembers about the user. Empty query lists the latest memories.",
            SearchMemoryArgs,
            R,
            lambda s, a: (
                s.memory.search(
                    a.query or "me preferences habits goals", k=a.limit, token_budget=800
                )
                or _recent_memories(s, a.limit)
            ),
            lambda a: "Search memory",
            returns_untrusted=True,
        )
    )

    r.register(
        Tool(
            "create_task",
            "Create a task or assignment. Only set deadline_at if the user stated a date. "
            "For a task that repeats (every week, month, year) set repeat and deadline_at "
            "(the first due date).",
            CreateTaskArgs,
            L,
            lambda s, a: s.tasks.create_task(
                title=a.title,
                description=a.description,
                deadline_at=a.deadline_at,
                priority=a.priority,
                kind=a.kind,
                category=a.category,
                recurrence_rule=rrule_for(a),
            ),
            lambda a: (
                f"Create {a.kind} {_q(a.title)}"
                + _repeat_text(a)
                + (f" due {a.deadline_at.isoformat()}" if a.deadline_at else "")
                + f", priority {a.priority}"
                + (f", category {_q(a.category, 60)}" if a.category else "")
                + (f", description {_q(a.description, 200)}" if a.description else "")
            ),
        )
    )
    r.register(
        Tool(
            "create_note",
            "Create a note.",
            CreateNoteArgs,
            L,
            lambda s, a: s.notes.create_note(
                title=a.title, body=a.body, folder=a.folder, tags=a.tags
            ),
            lambda a: (
                f"Create note {_q(a.title)}"
                + (f" in folder {_q(a.folder, 80)}" if a.folder else "")
                + (f" with tags {', '.join(_q(t, 40) for t in a.tags)}" if a.tags else "")
                + (f", body {_q(a.body, 300)} ({len(a.body)} characters)" if a.body else "")
            ),
        )
    )
    r.register(
        Tool(
            "remember",
            "Remember a stable fact or preference the user asked to remember.",
            RememberArgs,
            L,
            # Origin is decided by provenance, never by the model: a memory written in a tainted
            # turn (or via a confirmed action that came from imported content) is "imported";
            # otherwise it is "asta" (written by the assistant, not typed by the user). Both
            # taint every later turn that reads them (see orchestrator._memory_texts).
            _remember,
            lambda a: f"Remember: {a.text}",
            contextual=True,
        )
    )

    r.register(
        Tool(
            "update_task",
            "Change a task's title, description, deadline or priority.",
            UpdateTaskArgs,
            I,
            lambda s, a: s.tasks.update_task(
                str(a.task_id), a.model_dump(exclude={"task_id"}, exclude_none=True)
            ),
            lambda a: f"Update task {a.task_id}: {_changed(a)}",
            describe=_describe_update,
        )
    )
    r.register(
        Tool(
            "set_task_status",
            "Change a task's status (pending, in_progress, completed, canceled).",
            SetTaskStatusArgs,
            I,
            lambda s, a: s.tasks.transition_task(str(a.task_id), a.to),
            lambda a: f"Set task {a.task_id} to {a.to}",
            describe=_describe_status,
        )
    )
    r.register(
        Tool(
            "delete_task",
            "Delete a task and its work sessions.",
            DeleteTaskArgs,
            I,
            lambda s, a: s.tasks.delete_task(str(a.task_id)),
            lambda a: f"Delete task {a.task_id}",
            describe=_describe_delete_task,
        )
    )
    r.register(
        Tool(
            "create_event",
            "Create a calendar event. Repeating events: set repeat. Example: every Monday and "
            "Tuesday this month at 20:30 -> start_at = the first of those days at 20:30, "
            'repeat="weekly", repeat_days=["MO","TU"], '
            "repeat_until = the last day of the month.",
            CreateEventArgs,
            I,
            lambda s, a: s.events.create_event(
                title=a.title,
                start_at=a.start_at,
                end_at=_event_end(a),
                location=a.location,
                is_fixed=a.is_fixed,
                recurrence_rule=rrule_for(a),
            ),
            lambda a: (
                f"Create event {_q(a.title)}: {a.start_at.isoformat()} to "
                f"{_event_end(a).isoformat()}"
                + _repeat_text(a)
                + (f" at {_q(a.location, 200)}" if a.location else "")
                + (", fixed (cannot be moved by scheduling)" if a.is_fixed else ", flexible")
            ),
        )
    )
    r.register(
        Tool(
            "schedule_work_session",
            "Schedule a work session for a task (separate from its deadline).",
            ScheduleWorkSessionArgs,
            I,
            lambda s, a: s.sessions.create_session(
                task_id=str(a.task_id), start_at=a.start_at, end_at=a.end_at
            ),
            lambda a: (
                f"Schedule work on task {a.task_id}: {a.start_at.isoformat()} to "
                f"{a.end_at.isoformat()}"
            ),
            describe=_describe_schedule,
        )
    )
    r.register(
        Tool(
            "move_work_session",
            "Move an existing work session to a new time. Never moves fixed events.",
            MoveWorkSessionArgs,
            I,
            lambda s, a: s.sessions.move_session(
                str(a.session_id), start_at=a.start_at, end_at=a.end_at
            ),
            lambda a: (
                f"Move session {a.session_id} to {a.start_at.isoformat()} to {a.end_at.isoformat()}"
            ),
            describe=_describe_move,
        )
    )
    r.register(
        Tool(
            "bulk_move_deadlines",
            "Move the deadline of several tasks at once.",
            BulkMoveDeadlinesArgs,
            I,
            lambda s, a: s.tasks.bulk_move_deadlines([str(t) for t in a.task_ids], a.deadline_at),
            lambda a: f"Move deadline of {len(a.task_ids)} tasks to {a.deadline_at.isoformat()}",
            describe=_describe_bulk,
        )
    )
    r.register(
        Tool(
            "forget_memory",
            "Delete one remembered item: give its id, or 'about' with words from it.",
            ForgetMemoryArgs,
            I,
            _forget,
            lambda a: f"Forget memory {a.memory_id or a.about}",
            describe=_describe_forget,
        )
    )
    r.register(
        Tool(
            "delete_event",
            "Delete a calendar event (with all its repeats). Use find_events first to get the id.",
            DeleteEventArgs,
            I,
            lambda s, a: s.events.delete_event(str(a.event_id)),
            lambda a: f"Delete event {a.event_id}",
            describe=_describe_delete_event,
        )
    )
    r.register(
        Tool(
            "delete_note",
            "Delete a note.",
            DeleteNoteArgs,
            I,
            lambda s, a: s.notes.delete_note(str(a.note_id)),
            lambda a: f"Delete note {a.note_id}",
            describe=_describe_delete_note,
        )
    )
    return r


def _changed(a: UpdateTaskArgs) -> str:
    return ", ".join(sorted(a.model_dump(exclude={"task_id"}, exclude_none=True)))
