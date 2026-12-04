from collections.abc import Iterator
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, Query, Request
from sqlalchemy.orm import Session

from app.api.schemas import UtcDt
from app.config import Settings
from app.errors import ConfirmationRequired, ValidationFailed
from app.services.base import Ctx

MAX_RANGE = timedelta(days=366)


def get_ctx(request: Request) -> Iterator[Ctx]:
    st = request.app.state
    with Session(st.engine, expire_on_commit=False) as session:
        yield Ctx(session, st.workspace_id, st.clock)


CtxDep = Annotated[Ctx, Depends(get_ctx)]


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


SettingsDep = Annotated[Settings, Depends(get_settings)]


def confirm_required(confirm: Annotated[bool, Query()] = False) -> None:
    if not confirm:
        raise ConfirmationRequired("Deletion requires ?confirm=true.")


ConfirmDep = Depends(confirm_required)


class DateRange:
    def __init__(self, start: Annotated[UtcDt, Query()], end: Annotated[UtcDt, Query()]) -> None:
        if end <= start:
            raise ValidationFailed("end must be after start")
        if end - start > MAX_RANGE:
            raise ValidationFailed("range cannot exceed 366 days")
        self.start, self.end = start, end


RangeDep = Annotated[DateRange, Depends()]
