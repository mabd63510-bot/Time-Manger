"""Typed, strict payloads for AI Inbox proposals (what approval will create).

Used both to validate user edits and to re-validate at approval time; imported text never decides
which fields exist.
"""

from datetime import UTC, date, datetime
from typing import Annotated, Any

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    field_validator,
    model_validator,
)

from app.domain.enums import Priority

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
MIN_DT = datetime(1970, 1, 1, tzinfo=UTC)
MAX_DT = datetime(2200, 1, 1, tzinfo=UTC)

KINDS = ("task", "event", "note", "unclassified")


class _Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("*", mode="after")
    @classmethod
    def _utc(cls, v: Any) -> Any:
        if isinstance(v, datetime):
            v = v.astimezone(UTC)
            if not MIN_DT <= v <= MAX_DT:
                raise ValueError("datetime must be between 1970-01-01 and 2200-01-01")
        return v


class TaskPayload(_Payload):
    title: Title
    description: str = Field(default="", max_length=10_000)
    priority: Priority = Priority.MEDIUM
    category: Short | None = None
    deadline_at: AwareDatetime | None = None
    # A date written in the source without a time. Approval turns it into the end of that day
    # (23:59) in the user's time zone unless ``deadline_at`` is set explicitly.
    deadline_date: date | None = None
    estimated_minutes: int | None = Field(default=None, ge=1, le=60 * 24 * 30)
    # The calendar event this task gets you ready for (guessed by ASTA or picked by the user);
    # for a repeating event, which occurrence. Approval checks it still exists.
    event_id: str | None = Field(default=None, max_length=36)
    event_occurrence_start: AwareDatetime | None = None


class EventPayload(_Payload):
    title: Title
    description: str = Field(default="", max_length=10_000)
    start_at: AwareDatetime
    end_at: AwareDatetime
    all_day: bool = False
    location: str | None = Field(default=None, max_length=300)
    is_fixed: bool = True
    category: Short | None = None

    @model_validator(mode="after")
    def _range(self) -> "EventPayload":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        return self


class NotePayload(_Payload):
    title: Title
    body: str = Field(default="", max_length=200_000)
    folder: str = Field(default="", max_length=200)
    tags: list[Tag] = Field(default_factory=list, max_length=20)


class UnclassifiedPayload(_Payload):
    title: str | None = Field(default=None, max_length=300)


MODELS: dict[str, type[_Payload]] = {
    "task": TaskPayload,
    "event": EventPayload,
    "note": NotePayload,
    "unclassified": UnclassifiedPayload,
}


def validate_payload(kind: str, payload: dict[str, Any]) -> _Payload:
    """Raise ``pydantic.ValidationError`` if ``payload`` is not a valid proposal for ``kind``."""
    return MODELS[kind].model_validate(payload)


def error_details(exc: ValidationError) -> list[dict[str, Any]]:
    """Field paths and messages only; the offending input is never echoed back."""
    return [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
