"""Daily check-in: what happened to yesterday's (and the last week's) events and tasks."""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from app.api.deps import CtxDep
from app.services.checkin import AnswerIn, CheckInService

router = APIRouter(prefix="/check-in", tags=["check-in"])


class CheckInItem(BaseModel):
    kind: Literal["event", "task"]
    id: str
    title: str
    start_at: datetime = Field(description="Event occurrence start, or the task's deadline")
    end_at: datetime | None
    all_day: bool
    repeats: bool
    occurrence_start: datetime | None = Field(description="Send back when answering an event")


class CheckInList(BaseModel):
    items: list[CheckInItem]


class CheckInAnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["event", "task"]
    id: str = Field(min_length=1, max_length=36)
    answer: Literal["done", "skipped", "today"] = Field(
        description="done / skipped for events; tasks can also be moved to today"
    )
    occurrence_start: AwareDatetime | None = None

    @model_validator(mode="after")
    def _shape(self) -> "CheckInAnswerIn":
        if self.kind == "event" and self.occurrence_start is None:
            raise ValueError("An event answer needs occurrence_start.")
        if self.kind == "event" and self.answer == "today":
            raise ValueError("An event can only be answered done or skipped.")
        return self


class CheckInAnswersIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    answers: list[CheckInAnswerIn] = Field(min_length=1, max_length=100)


class CheckInAnswersOut(BaseModel):
    answered: int


@router.get("", response_model=CheckInList)
def list_check_in(ctx: CtxDep) -> CheckInList:
    """Past events and missed tasks of the last 7 days that still need an answer."""
    return CheckInList(items=[CheckInItem(**i) for i in CheckInService(ctx).pending()])


@router.post("/answers", response_model=CheckInAnswersOut)
def answer_check_in(body: CheckInAnswersIn, ctx: CtxDep) -> CheckInAnswersOut:
    """Answer one item, or several at once ("Mark all as done")."""
    n = CheckInService(ctx).answer([AnswerIn(**a.model_dump()) for a in body.answers])
    return CheckInAnswersOut(answered=n)
